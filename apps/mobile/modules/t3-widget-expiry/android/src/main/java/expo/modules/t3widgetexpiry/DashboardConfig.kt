package expo.modules.t3widgetexpiry

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.os.Bundle
import android.text.Editable
import android.text.InputType
import android.text.TextUtils
import android.text.TextWatcher
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToInt
import org.json.JSONArray
import org.json.JSONObject

class DashboardDefaults : DashboardConfig()

open class DashboardConfig : Activity() {
  private enum class WidgetMode {
    LIMITS,
    ATTENTION,
    MONITOR,
    DEFAULTS,
  }

  private data class LimitInfo(
    val id: String,
    val provider: String,
    val label: String,
    val remaining: Double?,
    val resetAt: Long?,
    val pace: String?,
  )

  private data class ItemInfo(
    val id: String,
    val kind: String,
    val title: String,
    val project: String?,
  )

  private data class DiskInfo(
    val id: String,
    val freeLabel: String?,
  )

  private data class HostInfo(
    val id: String,
    val name: String,
    val online: Boolean,
    val limits: List<LimitInfo>,
    val items: List<ItemInfo>,
    val metrics: Map<String, Double>,
    val disks: List<DiskInfo>,
  )

  private data class DashboardData(
    val appLight: Boolean,
    val hosts: List<HostInfo>,
  )

  private data class Palette(
    val isLight: Boolean,
    val bg: Int,
    val headerBg: Int,
    val panel: Int,
    val panelBorder: Int,
    val previewWell: Int,
    val previewWellBorder: Int,
    val chipBg: Int,
    val chipBorder: Int,
    val chipText: Int,
    val chipSelectedBg: Int,
    val chipSelectedBorder: Int,
    val chipSelectedText: Int,
    val tabTrackBg: Int,
    val tabTrackBorder: Int,
    val tabActiveBg: Int,
    val tabActiveBorder: Int,
    val tabActiveText: Int,
    val tabInactiveText: Int,
    val inputBg: Int,
    val inputBorder: Int,
    val primaryBtnBg: Int,
    val primaryBtnText: Int,
    val secondaryBtnBg: Int,
    val secondaryBtnBorder: Int,
    val secondaryBtnText: Int,
    val textPrimary: Int,
    val textSecondary: Int,
    val textMuted: Int,
    val divider: Int,
    val accentSoftBg: Int,
    val accentSoftText: Int,
    val onlineDot: Int,
    val offlineDot: Int,
    val switchTrackOn: Int,
    val switchThumbOn: Int,
    val switchTrackOff: Int,
    val switchThumbOff: Int,
    val ripple: Int,
  )

  private var widgetId: Int = AppWidgetManager.INVALID_APPWIDGET_ID
  private var widgetKind: String = KIND_DEFAULTS
  private var mode: WidgetMode = WidgetMode.DEFAULTS

  private var dashboardData: DashboardData = DashboardData(appLight = false, hosts = emptyList())
  private var baseSettingsJson: String = "{}"

  // Mutable config state preserved across rotation.
  private var activeTab: Int = TAB_CONTENT
  private var selectedTheme: String? = null
  private var selectedLayout: String? = null
  private var selectedHost: String? = null
  private var customBars: MutableList<String>? = null
  private var showPace: Boolean = true
  private var showTimers: Boolean = true
  private val selectedCategories: LinkedHashSet<String> = linkedSetOf()
  private var privateMode: Boolean = false
  private var selectedProject: String? = null
  private val selectedMetrics: LinkedHashSet<String> = linkedSetOf()
  private var metricsCustomized: Boolean = false
  private val selectedDrives: MutableList<String> = mutableListOf()
  private var drivesCustomized: Boolean = false

  private lateinit var palette: Palette
  private lateinit var previewHost: FrameLayout
  private lateinit var previewMetaView: TextView
  private var previewMaxHeightPx: Int = 0
  private lateinit var scrollView: ScrollView
  private lateinit var contentContainer: LinearLayout
  private var contentTabButton: TextView? = null
  private var appearanceTabButton: TextView? = null

  // Project filter views kept alive while typing so edits never dismiss the IME.
  private var projectEditText: EditText? = null
  private var projectClearButton: TextView? = null
  private val projectChipViews: MutableMap<String?, TextView> = linkedMapOf()
  private var suppressProjectWatcher: Boolean = false

  private val regularFont: Typeface by lazy { Typeface.create("sans-serif", Typeface.NORMAL) }
  private val mediumFont: Typeface by lazy { Typeface.create("sans-serif-medium", Typeface.NORMAL) }
  private val boldFont: Typeface by lazy { Typeface.create("sans-serif", Typeface.BOLD) }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setResult(RESULT_CANCELED)

    val rawId = runCatching {
      intent?.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
        ?: AppWidgetManager.INVALID_APPWIDGET_ID
    }.getOrElse {
      finish()
      return
    }

    val resolvedKind = if (rawId > AppWidgetManager.INVALID_APPWIDGET_ID) {
      runCatching { Dashboard.kind(this, rawId) }.getOrNull()?.trim()?.takeIf { it.isNotEmpty() }
    } else {
      null
    }

    if (resolvedKind != null && resolveMode(resolvedKind) != WidgetMode.DEFAULTS) {
      widgetId = rawId
      widgetKind = resolvedKind
      mode = resolveMode(resolvedKind)
      setResult(RESULT_CANCELED, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
    } else if (this is DashboardDefaults) {
      widgetId = AppWidgetManager.INVALID_APPWIDGET_ID
      widgetKind = resolvedKind ?: KIND_DEFAULTS
      mode = WidgetMode.DEFAULTS
      setResult(RESULT_CANCELED)
    } else {
      finish()
      return
    }

    requestWindowFeature(Window.FEATURE_NO_TITLE)
    palette = buildPalette(isSystemLightMode())
    configureWindow()

    dashboardData = parseDashboardData(runCatching { Dashboard.data(this) }.getOrElse { JSONObject() })

    val restoredScrollY = if (savedInstanceState != null) {
      val restoredJson = runCatching {
        JSONObject(savedInstanceState.getString(STATE_SETTINGS_JSON) ?: "{}")
      }.getOrElse { JSONObject() }
      baseSettingsJson = restoredJson.toString()
      activeTab = savedInstanceState.getInt(STATE_ACTIVE_TAB, TAB_CONTENT)
      loadStateFromJson(restoredJson)
      metricsCustomized = savedInstanceState.getBoolean(STATE_METRICS_CUSTOM, metricsCustomized)
      drivesCustomized = savedInstanceState.getBoolean(STATE_DRIVES_CUSTOM, drivesCustomized)
      savedInstanceState.getInt(STATE_SCROLL_Y, 0)
    } else {
      val initialJson = runCatching { Dashboard.settings(this, widgetId) }.getOrElse { JSONObject() }
      baseSettingsJson = initialJson.toString()
      activeTab = if (mode == WidgetMode.DEFAULTS) TAB_APPEARANCE else TAB_CONTENT
      loadStateFromJson(initialJson)
      0
    }

    ensureModeInvariants()
    buildRootLayout()
    renderTabs()
    renderActiveBody()
    refreshPreview()

    if (restoredScrollY > 0) {
      scrollView.post { scrollView.scrollTo(0, restoredScrollY) }
    }
  }

  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    outState.putString(STATE_SETTINGS_JSON, buildSettingsJson().toString())
    outState.putInt(STATE_ACTIVE_TAB, activeTab)
    outState.putBoolean(STATE_METRICS_CUSTOM, metricsCustomized)
    outState.putBoolean(STATE_DRIVES_CUSTOM, drivesCustomized)
    if (::scrollView.isInitialized) {
      outState.putInt(STATE_SCROLL_Y, scrollView.scrollY)
    }
  }

  private fun isSystemLightMode(): Boolean {
    val nightMask = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
    return nightMask != Configuration.UI_MODE_NIGHT_YES
  }

  private fun configureWindow() {
    window.setBackgroundDrawable(ColorDrawable(palette.bg))
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN)
    } else {
      @Suppress("DEPRECATION")
      window.setSoftInputMode(
        WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE or
          WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN,
      )
    }
    if (Build.VERSION.SDK_INT < 35) {
      @Suppress("DEPRECATION")
      window.statusBarColor = palette.headerBg
      @Suppress("DEPRECATION")
      window.navigationBarColor = palette.headerBg
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val flags =
        if (palette.isLight) {
          WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
            WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        } else {
          0
        }
      window.decorView.windowInsetsController?.setSystemBarsAppearance(
        flags,
        WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
          WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
      )
    } else {
      @Suppress("DEPRECATION")
      var vis = window.decorView.systemUiVisibility
      @Suppress("DEPRECATION")
      vis = if (palette.isLight) {
        vis or View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
      } else {
        vis and View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR.inv()
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        @Suppress("DEPRECATION")
        vis = if (palette.isLight) {
          vis or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        } else {
          vis and View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR.inv()
        }
      }
      @Suppress("DEPRECATION")
      window.decorView.systemUiVisibility = vis
    }
  }

  private fun loadStateFromJson(json: JSONObject) {
    selectedTheme = json.optNonNullString(KEY_THEME)?.takeIf { it in THEME_VALUES }
    selectedLayout = json.optNonNullString(KEY_LAYOUT)?.takeIf { it in LAYOUT_VALUES }
    selectedHost = json.optNonNullString(KEY_HOST)

    customBars = if (json.has(KEY_BARS) && !json.isNull(KEY_BARS)) {
      val arr = json.optJSONArray(KEY_BARS)
      if (arr != null) {
        val list = mutableListOf<String>()
        for (i in 0 until arr.length()) {
          val id = arr.optNonNullString(i) ?: continue
          if (id !in list) list.add(id)
        }
        list
      } else {
        null
      }
    } else {
      null
    }

    showPace = json.optBoolean(KEY_PACE, true)
    showTimers = json.optBoolean(KEY_TIMERS, true)

    selectedCategories.clear()
    val catArr = if (json.has(KEY_CATEGORIES) && !json.isNull(KEY_CATEGORIES)) {
      json.optJSONArray(KEY_CATEGORIES)
    } else {
      null
    }
    if (catArr != null) {
      for (i in 0 until catArr.length()) {
        val value = catArr.optNonNullString(i)?.lowercase(Locale.ROOT) ?: continue
        if (value in CATEGORY_ORDER) selectedCategories.add(value)
      }
    } else {
      selectedCategories.addAll(CATEGORY_ORDER)
    }

    privateMode = json.optBoolean(KEY_PRIVATE, false)
    selectedProject = json.optNonNullString(KEY_PROJECT)

    selectedMetrics.clear()
    val metricsArr = if (json.has(KEY_METRICS) && !json.isNull(KEY_METRICS)) {
      json.optJSONArray(KEY_METRICS)
    } else {
      null
    }
    if (metricsArr != null) {
      metricsCustomized = true
      for (i in 0 until metricsArr.length()) {
        val value = metricsArr.optNonNullString(i)?.lowercase(Locale.ROOT) ?: continue
        if (value in METRIC_ORDER) selectedMetrics.add(value)
      }
    }

    selectedDrives.clear()
    val drivesArr = if (json.has(KEY_DRIVES) && !json.isNull(KEY_DRIVES)) {
      json.optJSONArray(KEY_DRIVES)
    } else {
      null
    }
    if (drivesArr != null) {
      drivesCustomized = true
      for (i in 0 until drivesArr.length()) {
        val value = drivesArr.optNonNullString(i) ?: continue
        if (value !in selectedDrives) selectedDrives.add(value)
      }
    }
  }

  private fun ensureModeInvariants() {
    if (mode == WidgetMode.DEFAULTS) {
      if (selectedTheme == null) selectedTheme = "android"
      if (selectedLayout == null) selectedLayout = "auto"
      activeTab = TAB_APPEARANCE
      return
    }

    if (mode == WidgetMode.MONITOR) {
      val hosts = dashboardData.hosts
      if (hosts.isNotEmpty() && selectedHost == null) {
        selectedHost = hosts.firstOrNull { it.online }?.id ?: hosts.first().id
      }
      syncMonitorDefaultsForHost(selectedHostInfo())
    }
  }

  private fun syncMonitorDefaultsForHost(host: HostInfo?) {
    if (!metricsCustomized) {
      selectedMetrics.clear()
      val available = host?.metrics?.keys?.filter { it in METRIC_ORDER }.orEmpty()
      if (available.isNotEmpty()) {
        selectedMetrics.addAll(METRIC_ORDER.filter { it in available })
      } else {
        selectedMetrics.addAll(METRIC_ORDER)
      }
    }
    if (!drivesCustomized) {
      selectedDrives.clear()
      host?.disks?.forEach { disk ->
        if (disk.id !in selectedDrives) selectedDrives.add(disk.id)
      }
    }
  }

  private fun buildSettingsJson(): JSONObject {
    val out = runCatching { JSONObject(baseSettingsJson) }.getOrElse { JSONObject() }

    if (selectedTheme != null) {
      out.put(KEY_THEME, selectedTheme)
    } else {
      out.remove(KEY_THEME)
    }

    if (selectedLayout != null) {
      out.put(KEY_LAYOUT, selectedLayout)
    } else {
      out.remove(KEY_LAYOUT)
    }

    if (mode == WidgetMode.DEFAULTS) {
      return out
    }

    if (selectedHost != null) {
      out.put(KEY_HOST, selectedHost)
    } else {
      out.remove(KEY_HOST)
    }

    if (mode == WidgetMode.LIMITS) {
      val bars = customBars
      if (bars != null) {
        out.put(KEY_BARS, JSONArray(bars))
      } else {
        out.remove(KEY_BARS)
      }
      out.put(KEY_PACE, showPace)
      out.put(KEY_TIMERS, showTimers)
    }

    if (mode == WidgetMode.ATTENTION) {
      out.put(KEY_CATEGORIES, JSONArray(CATEGORY_ORDER.filter { it in selectedCategories }))
      out.put(KEY_PRIVATE, privateMode)
      val project = selectedProject?.trim().orEmpty()
      if (project.isNotEmpty()) {
        out.put(KEY_PROJECT, project)
      } else {
        out.remove(KEY_PROJECT)
      }
    }

    if (mode == WidgetMode.MONITOR) {
      out.put(KEY_METRICS, JSONArray(METRIC_ORDER.filter { it in selectedMetrics }))
      if (drivesCustomized || selectedDrives.isNotEmpty()) {
        out.put(KEY_DRIVES, JSONArray(selectedDrives))
      } else {
        out.remove(KEY_DRIVES)
      }
    }

    return out
  }

  private fun buildRootLayout() {
    val isLandscapeSplit =
      resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE &&
        resources.configuration.screenWidthDp >= 560

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setBackgroundColor(palette.bg)
      layoutParams = ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT,
      )
    }

    val topBar = buildHeaderBar(compact = isLandscapeSplit)
    root.addView(
      topBar,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ),
    )
    root.addView(buildDivider())

    val previewSection = buildStickyPreviewSection(compact = isLandscapeSplit)
    val tabsBar = if (mode != WidgetMode.DEFAULTS) buildSegmentedTabs() else null

    scrollView = ScrollView(this).apply {
      isFillViewport = true
      overScrollMode = View.OVER_SCROLL_IF_CONTENT_SCROLLS
      isVerticalScrollBarEnabled = false
    }
    contentContainer = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(16), dp(14), dp(16), dp(24))
    }
    scrollView.addView(
      contentContainer,
      FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
      ),
    )

    val bodyWrapper: View
    var stickyDockRef: LinearLayout? = null
    if (isLandscapeSplit) {
      val split = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          0,
          1f,
        )
      }
      val leftColumn = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setBackgroundColor(palette.headerBg)
        setPadding(dp(16), dp(12), dp(14), dp(12))
      }
      leftColumn.addView(
        previewSection,
        LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          0,
          1f,
        ),
      )
      if (tabsBar != null) {
        leftColumn.addView(
          tabsBar,
          LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
          ).apply { topMargin = dp(10) },
        )
      }
      split.addView(
        leftColumn,
        LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 0.42f),
      )
      split.addView(
        View(this).apply { setBackgroundColor(palette.divider) },
        LinearLayout.LayoutParams(dp(1), LinearLayout.LayoutParams.MATCH_PARENT),
      )
      split.addView(
        scrollView,
        LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 0.58f),
      )
      bodyWrapper = split
      root.addView(split)
    } else {
      val stickyDock = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setBackgroundColor(palette.headerBg)
        setPadding(dp(16), dp(12), dp(16), dp(12))
      }
      stickyDockRef = stickyDock
      stickyDock.addView(
        previewSection,
        LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        ),
      )
      if (tabsBar != null) {
        stickyDock.addView(
          tabsBar,
          LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
          ).apply { topMargin = dp(12) },
        )
      }
      root.addView(
        stickyDock,
        LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        ),
      )
      root.addView(buildDivider())
      bodyWrapper = scrollView
      root.addView(
        scrollView,
        LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f),
      )
    }

    root.addView(buildDivider())
    val bottomBar = buildBottomActionBar()
    root.addView(
      bottomBar,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ),
    )

    val topBaseTop = topBar.paddingTop
    val topBaseBottom = topBar.paddingBottom
    val bottomBaseTop = bottomBar.paddingTop
    val bottomBaseBottom = bottomBar.paddingBottom

    root.setOnApplyWindowInsetsListener { _, insets ->
      val left: Int
      val top: Int
      val right: Int
      val bottom: Int
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val sys = insets.getInsets(
          WindowInsets.Type.systemBars() or
            WindowInsets.Type.displayCutout() or
            WindowInsets.Type.ime(),
        )
        left = sys.left
        top = sys.top
        right = sys.right
        bottom = sys.bottom
      } else {
        @Suppress("DEPRECATION")
        left = insets.systemWindowInsetLeft
        @Suppress("DEPRECATION")
        top = insets.systemWindowInsetTop
        @Suppress("DEPRECATION")
        right = insets.systemWindowInsetRight
        @Suppress("DEPRECATION")
        bottom = insets.systemWindowInsetBottom
      }
      topBar.setPadding(dp(18) + left, topBaseTop + top, dp(18) + right, topBaseBottom)
      bottomBar.setPadding(dp(16) + left, bottomBaseTop, dp(16) + right, bottomBaseBottom + bottom)
      stickyDockRef?.setPadding(dp(16) + left, dp(12), dp(16) + right, dp(12))
      if (bodyWrapper is LinearLayout) {
        bodyWrapper.setPadding(left, 0, right, 0)
      } else {
        scrollView.setPadding(left, 0, right, 0)
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        WindowInsets.CONSUMED
      } else {
        @Suppress("DEPRECATION")
        insets.consumeSystemWindowInsets()
      }
    }

    setContentView(root)
    root.requestApplyInsets()
  }

  private fun buildHeaderBar(compact: Boolean): LinearLayout {
    val bar = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setBackgroundColor(palette.headerBg)
      setPadding(dp(18), dp(if (compact) 10 else 14), dp(18), dp(if (compact) 10 else 12))
    }

    val titleCol = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
    }
    val title = TextView(this).apply {
      text = when (mode) {
        WidgetMode.LIMITS -> "Subscription Limits"
        WidgetMode.ATTENTION -> "Needs Your Attention"
        WidgetMode.MONITOR -> "System Monitor"
        WidgetMode.DEFAULTS -> "Widget Defaults"
      }
      setTextColor(palette.textPrimary)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, if (compact) 17f else 19f)
      typeface = boldFont
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
    }
    val subtitle = TextView(this).apply {
      text = when (mode) {
        WidgetMode.LIMITS -> "Choose providers, bars, and pacing details"
        WidgetMode.ATTENTION -> "Filter approvals, questions, and alerts"
        WidgetMode.MONITOR -> "Pick a machine, live metrics, and drives"
        WidgetMode.DEFAULTS -> "Applies to widgets set to Inherit"
      }
      setTextColor(palette.textSecondary)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
      typeface = regularFont
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
    }
    titleCol.addView(title)
    titleCol.addView(
      subtitle,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.WRAP_CONTENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(2) },
    )
    bar.addView(
      titleCol,
      LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
    )

    val badge = TextView(this).apply {
      text = if (mode == WidgetMode.DEFAULTS) "GLOBAL" else widgetKind.uppercase(Locale.ROOT)
      setTextColor(palette.accentSoftText)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f)
      typeface = boldFont
      letterSpacing = 0.06f
      background = roundedRect(palette.accentSoftBg, dpF(999), 0, Color.TRANSPARENT)
      setPadding(dp(10), dp(4), dp(10), dp(4))
    }
    bar.addView(
      badge,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.WRAP_CONTENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { marginStart = dp(10) },
    )

    return bar
  }

  private fun buildStickyPreviewSection(compact: Boolean): LinearLayout {
    val container = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      background = roundedRect(palette.previewWell, dpF(18), dp(1), palette.previewWellBorder)
      setPadding(dp(12), dp(10), dp(12), dp(12))
    }

    val metaRow = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
    }
    val previewLabel = TextView(this).apply {
      text = "LIVE PREVIEW"
      setTextColor(palette.textSecondary)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f)
      typeface = boldFont
      letterSpacing = 0.08f
    }
    previewMetaView = TextView(this).apply {
      setTextColor(palette.textSecondary)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
      typeface = mediumFont
      gravity = Gravity.END
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
    }
    metaRow.addView(previewLabel)
    metaRow.addView(
      previewMetaView,
      LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
        marginStart = dp(8)
      },
    )
    container.addView(metaRow)

    previewMaxHeightPx = if (compact) dp(240) else dp(202)
    previewHost = MaxHeightFrameLayout(
      context = this,
      maxHeightPx = previewMaxHeightPx,
    ).apply {
      minimumHeight = dp(92)
    }
    container.addView(
      previewHost,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        if (compact) 0 else LinearLayout.LayoutParams.WRAP_CONTENT,
        if (compact) 1f else 0f,
      ).apply { topMargin = dp(8) },
    )

    return container
  }

  private fun buildSegmentedTabs(): LinearLayout {
    val track = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      background = roundedRect(palette.tabTrackBg, dpF(14), dp(1), palette.tabTrackBorder)
      setPadding(dp(4), dp(4), dp(4), dp(4))
    }

    val contentBtn = createTabButton("Content") {
      if (activeTab != TAB_CONTENT) {
        activeTab = TAB_CONTENT
        renderTabs()
        renderActiveBody()
      }
    }
    val appearanceBtn = createTabButton("Appearance") {
      if (activeTab != TAB_APPEARANCE) {
        activeTab = TAB_APPEARANCE
        renderTabs()
        renderActiveBody()
      }
    }
    contentTabButton = contentBtn
    appearanceTabButton = appearanceBtn

    track.addView(
      contentBtn,
      LinearLayout.LayoutParams(0, dp(38), 1f),
    )
    track.addView(
      appearanceBtn,
      LinearLayout.LayoutParams(0, dp(38), 1f).apply { marginStart = dp(4) },
    )
    return track
  }

  private fun createTabButton(label: String, onClick: () -> Unit): TextView =
    TextView(this).apply {
      text = label
      gravity = Gravity.CENTER
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f)
      isClickable = true
      isFocusable = true
      setOnClickListener { onClick() }
    }

  private fun renderTabs() {
    styleTabButton(contentTabButton, activeTab == TAB_CONTENT)
    styleTabButton(appearanceTabButton, activeTab == TAB_APPEARANCE)
  }

  private fun styleTabButton(button: TextView?, selected: Boolean) {
    if (button == null) return
    button.isSelected = selected
    if (selected) {
      button.setTextColor(palette.tabActiveText)
      button.typeface = boldFont
      button.background = rippleRounded(
        palette.tabActiveBg,
        dpF(10),
        dp(1),
        palette.tabActiveBorder,
      )
    } else {
      button.setTextColor(palette.tabInactiveText)
      button.typeface = mediumFont
      button.background = rippleRounded(Color.TRANSPARENT, dpF(10), 0, Color.TRANSPARENT)
    }
  }

  private fun buildBottomActionBar(): LinearLayout {
    val bar = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setBackgroundColor(palette.headerBg)
      setPadding(dp(16), dp(12), dp(16), dp(14))
    }

    val cancelButton = TextView(this).apply {
      text = "Cancel"
      gravity = Gravity.CENTER
      setTextColor(palette.secondaryBtnText)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
      typeface = mediumFont
      background = rippleRounded(
        palette.secondaryBtnBg,
        dpF(14),
        dp(1),
        palette.secondaryBtnBorder,
      )
      isClickable = true
      isFocusable = true
      setOnClickListener {
        finish()
      }
    }

    val saveButton = TextView(this).apply {
      text = "Save"
      gravity = Gravity.CENTER
      setTextColor(palette.primaryBtnText)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
      typeface = boldFont
      background = rippleRounded(palette.primaryBtnBg, dpF(14), 0, Color.TRANSPARENT)
      isClickable = true
      isFocusable = true
      setOnClickListener {
        commitAndFinish()
      }
    }

    bar.addView(cancelButton, LinearLayout.LayoutParams(0, dp(46), 1f))
    bar.addView(
      saveButton,
      LinearLayout.LayoutParams(0, dp(46), 1.35f).apply { marginStart = dp(10) },
    )
    return bar
  }

  private fun commitAndFinish() {
    ensureModeInvariants()
    val settings = buildSettingsJson()
    Dashboard.save(this, widgetId, settings)
    if (mode != WidgetMode.DEFAULTS && widgetId > AppWidgetManager.INVALID_APPWIDGET_ID) {
      setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
    } else {
      setResult(RESULT_OK)
    }
    finish()
  }

  private fun refreshPreview() {
    val settings = buildSettingsJson()
    val defaults = Dashboard.settings(this, AppWidgetManager.INVALID_APPWIDGET_ID)
    val themeSummary = themeLabel(selectedTheme ?: defaults.optString(KEY_THEME, "android"))
    val layoutSummary = layoutLabel(selectedLayout ?: defaults.optString(KEY_LAYOUT, "auto"))
    previewMetaView.text = listOfNotNull(themeSummary, layoutSummary,
      "Private".takeIf { mode == WidgetMode.ATTENTION && privateMode }).joinToString(" · ")

    val view = runCatching {
      Dashboard.preview(this, if (mode == WidgetMode.DEFAULTS) "limits" else widgetKind, settings)
    }.getOrNull()

    previewHost.removeAllViews()
    if (view != null) {
      (view.parent as? ViewGroup)?.removeView(view)
      val requestedHeight = view.layoutParams?.height
        ?.takeIf { it > 0 }
        ?.let { minOf(it, previewMaxHeightPx) }
        ?: ViewGroup.LayoutParams.WRAP_CONTENT
      previewHost.addView(
        view,
        FrameLayout.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          requestedHeight,
          Gravity.CENTER,
        ),
      )
    } else {
      val fallback = TextView(this).apply {
        text = "Preview updates when widget data is available"
        setTextColor(palette.textMuted)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
        typeface = regularFont
        gravity = Gravity.CENTER
        setPadding(dp(12), dp(20), dp(12), dp(20))
      }
      previewHost.addView(
        fallback,
        FrameLayout.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.WRAP_CONTENT,
          Gravity.CENTER,
        ),
      )
    }
  }

  private fun renderActiveBody() {
    projectEditText = null
    projectClearButton = null
    projectChipViews.clear()
    contentContainer.removeAllViews()

    if (mode == WidgetMode.DEFAULTS || activeTab == TAB_APPEARANCE) {
      renderAppearanceTab()
      return
    }

    when (mode) {
      WidgetMode.LIMITS -> renderLimitsContent()
      WidgetMode.ATTENTION -> renderAttentionContent()
      WidgetMode.MONITOR -> renderMonitorContent()
      WidgetMode.DEFAULTS -> renderAppearanceTab()
    }
  }

  private fun renderLimitsContent() {
    addHostPanel(required = false, subtitle = "Filter usage bars to one machine or show all")

    val availableLimits = availableLimitsForSelection()
    val activeIds = effectiveBarIds(availableLimits)
    val limitsById = availableLimits.associateBy { it.id }

    // Per-provider bars panel.
    val barsPanel = createPanel()
    val header = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
    }
    val titleCol = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    titleCol.addView(sectionTitle("Bars"))
    titleCol.addView(
      sectionSubtitle(
        if (customBars == null) {
          "Using weekly defaults"
        } else {
          "${customBars!!.size} selected · custom order"
        },
      ),
    )
    header.addView(titleCol, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))

    if (customBars != null) {
      val resetBtn = TextView(this).apply {
        text = "Weekly defaults"
        setTextColor(palette.accentSoftText)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        typeface = mediumFont
        background = rippleRounded(palette.accentSoftBg, dpF(999), 0, Color.TRANSPARENT)
        setPadding(dp(11), dp(6), dp(11), dp(6))
        isClickable = true
        isFocusable = true
        setOnClickListener {
          customBars = null
          renderActiveBody()
          refreshPreview()
        }
      }
      header.addView(resetBtn)
    }
    barsPanel.addView(header)

    if (availableLimits.isEmpty()) {
      barsPanel.addView(
        emptyCaption("No usage bars synced yet. Open the app to load your connected providers."),
        LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = dp(10) },
      )
    } else {
      val grouped = linkedMapOf<String, MutableList<LimitInfo>>()
      for (limit in availableLimits) {
        val groupKey = formatProviderName(limit.provider)
        grouped.getOrPut(groupKey) { mutableListOf() }.add(limit)
      }

      var firstGroup = true
      for ((providerName, providerLimits) in grouped) {
        val groupHeader = TextView(this).apply {
          text = providerName
          setTextColor(palette.textSecondary)
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
          typeface = boldFont
          letterSpacing = 0.03f
        }
        barsPanel.addView(
          groupHeader,
          LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
          ).apply { topMargin = dp(if (firstGroup) 12 else 14) },
        )
        firstGroup = false

        val flow = createChipFlow()
        for (limit in providerLimits) {
          val isSelected = limit.id in activeIds
          val chipText = formatLimitChipLabel(limit)
          flow.addView(
            multiChip(chipText, selected = isSelected) {
              toggleBar(limit.id, availableLimits)
            },
          )
        }
        barsPanel.addView(
          flow,
          LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
          ).apply { topMargin = dp(8) },
        )
      }
    }
    addPanel(barsPanel)

    // Reorder panel for selected/active bars.
    if (activeIds.isNotEmpty() || customBars != null) {
      val orderPanel = createPanel()
      orderPanel.addView(sectionTitle("Bar order"))
      orderPanel.addView(
        sectionSubtitle(
          if (activeIds.isEmpty()) {
            "Select any bar above or restore weekly defaults"
          } else {
            "Arrange how bars stack from top to bottom"
          },
        ),
      )

      if (activeIds.isNotEmpty()) {
        val listWrap = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        activeIds.forEachIndexed { index, id ->
          if (index > 0) {
            listWrap.addView(
              buildDivider(),
              LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(1),
              ).apply {
                topMargin = dp(6)
                bottomMargin = dp(6)
              },
            )
          }
          val info = limitsById[id]
          listWrap.addView(
            buildReorderRow(
              position = index,
              total = activeIds.size,
              title = info?.label?.ifBlank { id } ?: id,
              subtitle = buildString {
                if (info != null) {
                  append(formatProviderName(info.provider))
                  if (info.remaining != null) {
                    append(" · ")
                    append(info.remaining.roundToInt())
                    append('%')
                  }
                } else {
                  append("Saved bar")
                }
              },
              onMoveUp = { moveBar(index, -1, availableLimits) },
              onMoveDown = { moveBar(index, +1, availableLimits) },
              onRemove = { removeBar(id, availableLimits) },
            ),
          )
        }
        orderPanel.addView(
          listWrap,
          LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
          ).apply { topMargin = dp(10) },
        )
      }
      addPanel(orderPanel)
    }

    // Pace & timers toggles panel.
    val displayPanel = createPanel()
    displayPanel.addView(sectionTitle("Indicators"))
    displayPanel.addView(
      buildSwitchRow(
        title = "Pace indicator",
        subtitle = "Show ahead or behind usage pace",
        checked = showPace,
      ) { checked ->
        showPace = checked
        refreshPreview()
      },
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(8) },
    )
    displayPanel.addView(
      buildDivider(),
      LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(1)).apply {
        topMargin = dp(8)
        bottomMargin = dp(8)
      },
    )
    displayPanel.addView(
      buildSwitchRow(
        title = "Reset timers",
        subtitle = "Show the next reset time for each limit",
        checked = showTimers,
      ) { checked ->
        showTimers = checked
        refreshPreview()
      },
    )
    addPanel(displayPanel)
  }

  private fun renderAttentionContent() {
    addHostPanel(required = false, subtitle = "Show items from one machine or across all")

    val activeItems = availableItemsForSelection()
    val countsByKind = activeItems.groupingBy { it.kind.lowercase(Locale.ROOT) }.eachCount()

    // Categories filter panel.
    val catPanel = createPanel()
    val catHeader = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
    }
    val catTitleCol = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    catTitleCol.addView(sectionTitle("Categories"))
    catTitleCol.addView(sectionSubtitle("Choose which attention items appear"))
    catHeader.addView(
      catTitleCol,
      LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
    )
    if (selectedCategories.size < CATEGORY_ORDER.size) {
      val selectAll = TextView(this).apply {
        text = "✓ Select all"
        setTextColor(palette.accentSoftText)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        typeface = mediumFont
        background = rippleRounded(palette.accentSoftBg, dpF(999), 0, Color.TRANSPARENT)
        setPadding(dp(11), dp(6), dp(11), dp(6))
        isClickable = true
        isFocusable = true
        setOnClickListener {
          selectedCategories.clear()
          selectedCategories.addAll(CATEGORY_ORDER)
          renderActiveBody()
          refreshPreview()
        }
      }
      catHeader.addView(selectAll)
    }
    catPanel.addView(catHeader)

    val catFlow = createChipFlow()
    for (category in CATEGORY_ORDER) {
      val count = countsByKind[category] ?: 0
      val baseLabel = categoryLabel(category)
      val label = if (count > 0) "$baseLabel · $count" else baseLabel
      catFlow.addView(
        multiChip(label, selected = category in selectedCategories) {
          if (category in selectedCategories) {
            selectedCategories.remove(category)
          } else {
            selectedCategories.add(category)
          }
          renderActiveBody()
          refreshPreview()
        },
      )
    }
    catPanel.addView(
      catFlow,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(10) },
    )
    addPanel(catPanel)

    // Project filter panel.
    val projectPanel = createPanel()
    projectPanel.addView(sectionTitle("Project filter"))
    projectPanel.addView(sectionSubtitle("Choose a project or enter its name"))

    val projects = activeItems.mapNotNull { it.project }.distinct()
    val projectFlow = createChipFlow()
    val allChip = createChip("All projects", selected = selectedProject.isNullOrBlank()) {
      selectProjectFromChip(null)
    }
    projectChipViews[null] = allChip
    projectFlow.addView(allChip)

    for (projectName in projects) {
      val chip = createChip(
        projectName,
        selected = selectedProject.equals(projectName, ignoreCase = true),
      ) {
        selectProjectFromChip(projectName)
      }
      projectChipViews[projectName] = chip
      projectFlow.addView(chip)
    }
    projectPanel.addView(
      projectFlow,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(10) },
    )

    val inputRow = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      background = roundedRect(palette.inputBg, dpF(12), dp(1), palette.inputBorder)
      setPadding(dp(12), dp(2), dp(6), dp(2))
    }
    val editText = EditText(this).apply {
      setText(selectedProject.orEmpty())
      hint = "Project name (optional)"
      setTextColor(palette.textPrimary)
      setHintTextColor(palette.textMuted)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
      typeface = regularFont
      background = null
      isSingleLine = true
      imeOptions = EditorInfo.IME_ACTION_DONE
      inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
      setPadding(0, dp(10), dp(6), dp(10))
      addTextChangedListener(object : TextWatcher {
        override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
        override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = Unit
        override fun afterTextChanged(s: Editable?) {
          if (suppressProjectWatcher) return
          selectedProject = s?.toString()?.trim()?.takeIf { it.isNotEmpty() }
          updateProjectFilterControls()
          refreshPreview()
        }
      })
    }
    val clearBtn = TextView(this).apply {
      text = "×"
      contentDescription = "Clear project filter"
      gravity = Gravity.CENTER
      setTextColor(palette.textSecondary)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
      typeface = mediumFont
      background = rippleRounded(Color.TRANSPARENT, dpF(999), 0, Color.TRANSPARENT)
      visibility = if (selectedProject.isNullOrBlank()) View.GONE else View.VISIBLE
      isClickable = true
      isFocusable = true
      setOnClickListener { selectProjectFromChip(null) }
    }
    projectEditText = editText
    projectClearButton = clearBtn

    inputRow.addView(editText, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
    inputRow.addView(clearBtn, LinearLayout.LayoutParams(dp(34), dp(34)))
    projectPanel.addView(
      inputRow,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(10) },
    )
    addPanel(projectPanel)

    // Privacy panel.
    val privacyPanel = createPanel()
    privacyPanel.addView(sectionTitle("Privacy"))
    privacyPanel.addView(
      buildSwitchRow(
        title = "Hide thread titles",
        subtitle = "Replace titles with generic category summaries",
        checked = privateMode,
      ) { checked ->
        privateMode = checked
        refreshPreview()
      },
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(8) },
    )
    addPanel(privacyPanel)
  }

  private fun renderMonitorContent() {
    addHostPanel(
      required = mode == WidgetMode.MONITOR,
      subtitle = if (mode == WidgetMode.MONITOR) {
        "Select one machine to monitor"
      } else {
        "Select a machine for hardware stats"
      },
    )

    val host = selectedHostInfo()

    // Metrics panel.
    val metricsPanel = createPanel()
    metricsPanel.addView(sectionTitle("Metrics"))
    metricsPanel.addView(sectionSubtitle("Choose live utilization gauges to display"))

    val metricsFlow = createChipFlow()
    for (metric in METRIC_ORDER) {
      val value = host?.metrics?.get(metric)
      val label = if (value != null && !value.isNaN()) {
        "${metricLabel(metric)} · ${value.roundToInt()}%"
      } else {
        metricLabel(metric)
      }
      metricsFlow.addView(
        multiChip(label, selected = metric in selectedMetrics) {
          metricsCustomized = true
          if (metric in selectedMetrics) {
            selectedMetrics.remove(metric)
          } else {
            selectedMetrics.add(metric)
          }
          renderActiveBody()
          refreshPreview()
        },
      )
    }
    metricsPanel.addView(
      metricsFlow,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(10) },
    )
    addPanel(metricsPanel)

    // Drives panel.
    val drivesPanel = createPanel()
    drivesPanel.addView(sectionTitle("Drives"))
    drivesPanel.addView(sectionSubtitle("Select storage volumes from the chosen machine"))

    val hostDisks = host?.disks.orEmpty()
    val extraSavedDrives = selectedDrives.filter { saved -> hostDisks.none { it.id == saved } }

    if (hostDisks.isEmpty() && extraSavedDrives.isEmpty()) {
      drivesPanel.addView(
        emptyCaption(
          if (host == null) {
            "Connect a machine in the app to choose drives."
          } else {
            "No drives reported by ${host.name}."
          },
        ),
        LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = dp(10) },
      )
    } else {
      val drivesFlow = createChipFlow()
      for (disk in hostDisks) {
        val label = if (!disk.freeLabel.isNullOrBlank()) {
          "${disk.id} ${disk.freeLabel} free"
        } else {
          disk.id
        }
        drivesFlow.addView(
          multiChip(label, selected = disk.id in selectedDrives) {
            drivesCustomized = true
            if (disk.id in selectedDrives) {
              selectedDrives.remove(disk.id)
            } else {
              selectedDrives.add(disk.id)
            }
            renderActiveBody()
            refreshPreview()
          },
        )
      }
      for (savedId in extraSavedDrives) {
        drivesFlow.addView(
          multiChip(savedId, selected = true) {
            drivesCustomized = true
            selectedDrives.remove(savedId)
            renderActiveBody()
            refreshPreview()
          },
        )
      }
      drivesPanel.addView(
        drivesFlow,
        LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = dp(10) },
      )
    }
    addPanel(drivesPanel)
  }

  private fun renderAppearanceTab() {
    val isDefaults = mode == WidgetMode.DEFAULTS

    // Theme panel.
    val themePanel = createPanel()
    themePanel.addView(sectionTitle("Theme"))
    themePanel.addView(
      sectionSubtitle(
        if (isDefaults) {
          "Default color palette for widgets set to Inherit"
        } else {
          "Override the color palette for this widget"
        },
      ),
    )

    val themeFlow = createChipFlow()
    if (!isDefaults) {
      themeFlow.addView(
        createChip("Inherit", selected = selectedTheme == null) {
          selectedTheme = null
          renderActiveBody()
          refreshPreview()
        },
      )
    }
    for (value in THEME_VALUES) {
      themeFlow.addView(
        createChip(themeLabel(value), selected = selectedTheme == value) {
          selectedTheme = value
          renderActiveBody()
          refreshPreview()
        },
      )
    }
    themePanel.addView(
      themeFlow,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(10) },
    )
    themePanel.addView(
      helperCaption(themeDescription(selectedTheme)),
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(10) },
    )
    addPanel(themePanel)

    // Layout panel.
    val layoutPanel = createPanel()
    layoutPanel.addView(sectionTitle("Layout"))
    layoutPanel.addView(
      sectionSubtitle(
        if (isDefaults) {
          "Default density for widgets set to Inherit"
        } else {
          "Adjust spacing and information density"
        },
      ),
    )

    val layoutFlow = createChipFlow()
    if (!isDefaults) {
      layoutFlow.addView(
        createChip("Inherit", selected = selectedLayout == null) {
          selectedLayout = null
          renderActiveBody()
          refreshPreview()
        },
      )
    }
    for (value in LAYOUT_VALUES) {
      layoutFlow.addView(
        createChip(layoutLabel(value), selected = selectedLayout == value) {
          selectedLayout = value
          renderActiveBody()
          refreshPreview()
        },
      )
    }
    layoutPanel.addView(
      layoutFlow,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(10) },
    )
    layoutPanel.addView(
      helperCaption(layoutDescription(selectedLayout)),
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(10) },
    )
    addPanel(layoutPanel)
  }

  private fun addHostPanel(required: Boolean, subtitle: String) {
    val panel = createPanel()
    val header = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
    }
    val titleCol = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    titleCol.addView(sectionTitle("Machine"))
    titleCol.addView(sectionSubtitle(subtitle))
    header.addView(titleCol, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
    if (required) {
      val reqBadge = TextView(this).apply {
        text = "Required"
        setTextColor(palette.textMuted)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
        typeface = mediumFont
      }
      header.addView(reqBadge)
    }
    panel.addView(header)

    val hosts = dashboardData.hosts
    if (required && hosts.isEmpty()) {
      panel.addView(
        emptyCaption("No machines synced yet. Open the app to connect a machine."),
        LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = dp(10) },
      )
      addPanel(panel)
      return
    }

    val flow = createChipFlow()
    if (!required) {
      flow.addView(
        createChip("All machines", selected = selectedHost == null) {
          if (selectedHost != null) {
            selectedHost = null
            renderActiveBody()
            refreshPreview()
          }
        },
      )
    }

    for (host in hosts) {
      flow.addView(
        createHostChip(
          label = host.name,
          online = host.online,
          selected = selectedHost == host.id,
        ) {
          if (selectedHost != host.id) {
            selectedHost = host.id
            if (mode == WidgetMode.MONITOR) {
              onMonitorHostChanged(host)
            }
            renderActiveBody()
            refreshPreview()
          }
        },
      )
    }

    val orphanHost = selectedHost?.takeIf { id -> hosts.none { it.id == id } }
    if (orphanHost != null) {
      flow.addView(
        createHostChip(label = orphanHost, online = false, selected = true) {
          if (!required) {
            selectedHost = null
            renderActiveBody()
            refreshPreview()
          }
        },
      )
    }

    panel.addView(
      flow,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(10) },
    )
    addPanel(panel)
  }

  private fun onMonitorHostChanged(host: HostInfo) {
    if (!metricsCustomized) {
      syncMonitorDefaultsForHost(host)
    }
    if (drivesCustomized) {
      val hostDiskIds = host.disks.map { it.id }.toSet()
      val retained = selectedDrives.filter { it in hostDiskIds }
      selectedDrives.clear()
      if (retained.isNotEmpty()) {
        selectedDrives.addAll(retained)
      } else {
        drivesCustomized = false
        host.disks.forEach { disk ->
          if (disk.id !in selectedDrives) selectedDrives.add(disk.id)
        }
      }
    } else {
      selectedDrives.clear()
      host.disks.forEach { disk ->
        if (disk.id !in selectedDrives) selectedDrives.add(disk.id)
      }
    }
  }

  private fun selectProjectFromChip(projectName: String?) {
    selectedProject = projectName?.trim()?.takeIf { it.isNotEmpty() }
    suppressProjectWatcher = true
    projectEditText?.let { edit ->
      val nextText = selectedProject.orEmpty()
      if (edit.text?.toString() != nextText) {
        edit.setText(nextText)
        edit.setSelection(nextText.length)
      }
    }
    suppressProjectWatcher = false
    updateProjectFilterControls()
    refreshPreview()
  }

  private fun updateProjectFilterControls() {
    projectClearButton?.visibility = if (selectedProject.isNullOrBlank()) View.GONE else View.VISIBLE
    for ((chipKey, chipView) in projectChipViews) {
      val selected = if (chipKey == null) {
        selectedProject.isNullOrBlank()
      } else {
        selectedProject.equals(chipKey, ignoreCase = true)
      }
      styleChipView(chipView, selected)
    }
  }

  private fun selectedHostInfo(): HostInfo? {
    val id = selectedHost ?: return null
    return dashboardData.hosts.firstOrNull { it.id == id }
  }

  private fun availableLimitsForSelection(): List<LimitInfo> {
    val hostId = selectedHost
    val sourceHosts = if (hostId != null) {
      dashboardData.hosts.filter { it.id == hostId }
    } else {
      // Prefer online hosts when deduplicating shared limit IDs across machines.
      dashboardData.hosts.sortedByDescending { it.online }
    }
    val seen = linkedSetOf<String>()
    val out = mutableListOf<LimitInfo>()
    for (host in sourceHosts) {
      for (limit in host.limits) {
        if (seen.add(limit.id)) {
          out.add(limit)
        }
      }
    }
    return out
  }

  private fun availableItemsForSelection(): List<ItemInfo> {
    val hostId = selectedHost
    val sourceHosts = if (hostId != null) {
      dashboardData.hosts.filter { it.id == hostId }
    } else {
      dashboardData.hosts
    }
    val seen = linkedSetOf<String>()
    val out = mutableListOf<ItemInfo>()
    for (host in sourceHosts) {
      for (item in host.items) {
        if (seen.add(item.id)) {
          out.add(item)
        }
      }
    }
    return out
  }

  private fun defaultWeeklyBarIds(availableLimits: List<LimitInfo>): List<String> {
    return availableLimits.filter { it.label.contains("week", ignoreCase = true) }
      .distinctBy { it.provider }.map { it.id }
  }

  private fun effectiveBarIds(availableLimits: List<LimitInfo>): List<String> =
    customBars ?: defaultWeeklyBarIds(availableLimits)

  private fun toggleBar(barId: String, availableLimits: List<LimitInfo>) {
    val list = customBars ?: defaultWeeklyBarIds(availableLimits).toMutableList().also {
      customBars = it
    }
    if (barId in list) {
      list.remove(barId)
    } else {
      list.add(barId)
    }
    renderActiveBody()
    refreshPreview()
  }

  private fun moveBar(index: Int, delta: Int, availableLimits: List<LimitInfo>) {
    val list = customBars ?: defaultWeeklyBarIds(availableLimits).toMutableList().also {
      customBars = it
    }
    val target = index + delta
    if (index !in list.indices || target !in list.indices) return
    val item = list.removeAt(index)
    list.add(target, item)
    renderActiveBody()
    refreshPreview()
  }

  private fun removeBar(barId: String, availableLimits: List<LimitInfo>) {
    val list = customBars ?: defaultWeeklyBarIds(availableLimits).toMutableList().also {
      customBars = it
    }
    list.remove(barId)
    renderActiveBody()
    refreshPreview()
  }

  private fun buildReorderRow(
    position: Int,
    total: Int,
    title: String,
    subtitle: String,
    onMoveUp: () -> Unit,
    onMoveDown: () -> Unit,
    onRemove: () -> Unit,
  ): LinearLayout {
    val row = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(0, dp(2), 0, dp(2))
    }

    val indexBadge = TextView(this).apply {
      text = "${position + 1}"
      gravity = Gravity.CENTER
      setTextColor(palette.accentSoftText)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
      typeface = boldFont
      background = roundedRect(palette.accentSoftBg, dpF(8), 0, Color.TRANSPARENT)
    }
    row.addView(indexBadge, LinearLayout.LayoutParams(dp(26), dp(26)))

    val textCol = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    textCol.addView(
      TextView(this).apply {
        text = title
        setTextColor(palette.textPrimary)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
        typeface = mediumFont
        maxLines = 1
        ellipsize = TextUtils.TruncateAt.END
      },
    )
    textCol.addView(
      TextView(this).apply {
        text = subtitle
        setTextColor(palette.textSecondary)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        typeface = regularFont
        maxLines = 1
        ellipsize = TextUtils.TruncateAt.END
      },
    )
    row.addView(
      textCol,
      LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
        marginStart = dp(10)
        marginEnd = dp(6)
      },
    )

    val canUp = position > 0
    val canDown = position < total - 1

    row.addView(
      createIconActionButton("↑", "Move up", enabled = canUp, onClick = onMoveUp),
      LinearLayout.LayoutParams(dp(34), dp(34)),
    )
    row.addView(
      createIconActionButton("↓", "Move down", enabled = canDown, onClick = onMoveDown),
      LinearLayout.LayoutParams(dp(34), dp(34)).apply { marginStart = dp(4) },
    )
    row.addView(
      createIconActionButton("×", "Remove", enabled = true, onClick = onRemove),
      LinearLayout.LayoutParams(dp(34), dp(34)).apply { marginStart = dp(4) },
    )
    return row
  }

  private fun createIconActionButton(
    glyph: String,
    description: String,
    enabled: Boolean,
    onClick: () -> Unit,
  ): TextView =
    TextView(this).apply {
      text = glyph
      contentDescription = description
      gravity = Gravity.CENTER
      setTextColor(palette.chipText)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
      typeface = boldFont
      background = rippleRounded(palette.chipBg, dpF(10), dp(1), palette.chipBorder)
      isEnabled = enabled
      isClickable = enabled
      isFocusable = enabled
      alpha = if (enabled) 1f else 0.32f
      if (enabled) {
        setOnClickListener { onClick() }
      }
    }

  private fun buildSwitchRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onToggle: (Boolean) -> Unit,
  ): LinearLayout {
    val row = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      background = rippleRounded(Color.TRANSPARENT, dpF(10), 0, Color.TRANSPARENT)
      setPadding(dp(2), dp(6), dp(2), dp(6))
      isClickable = true
      isFocusable = true
    }

    val textCol = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    textCol.addView(
      TextView(this).apply {
        text = title
        setTextColor(palette.textPrimary)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f)
        typeface = mediumFont
      },
    )
    textCol.addView(
      TextView(this).apply {
        text = subtitle
        setTextColor(palette.textSecondary)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        typeface = regularFont
      },
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.WRAP_CONTENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(2) },
    )

    val switchView = Switch(this).apply {
      showText = false
      isChecked = checked
      thumbTintList = ColorStateList(
        arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()),
        intArrayOf(palette.switchThumbOn, palette.switchThumbOff),
      )
      trackTintList = ColorStateList(
        arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()),
        intArrayOf(palette.switchTrackOn, palette.switchTrackOff),
      )
      setOnCheckedChangeListener { _, isChecked ->
        onToggle(isChecked)
      }
    }

    row.setOnClickListener {
      switchView.isChecked = !switchView.isChecked
    }

    row.addView(
      textCol,
      LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
        marginEnd = dp(12)
      },
    )
    row.addView(switchView)
    return row
  }

  private fun createPanel(): LinearLayout =
    LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      background = roundedRect(palette.panel, dpF(16), dp(1), palette.panelBorder)
      setPadding(dp(16), dp(14), dp(16), dp(16))
    }

  private fun addPanel(panel: View) {
    val lp = LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      LinearLayout.LayoutParams.WRAP_CONTENT,
    )
    if (contentContainer.childCount > 0) {
      lp.topMargin = dp(12)
    }
    contentContainer.addView(panel, lp)
  }

  private fun sectionTitle(text: String): TextView =
    TextView(this).apply {
      this.text = text
      setTextColor(palette.textPrimary)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
      typeface = boldFont
    }

  private fun sectionSubtitle(text: String): TextView =
    TextView(this).apply {
      this.text = text
      setTextColor(palette.textSecondary)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
      typeface = regularFont
    }

  private fun emptyCaption(text: String): TextView =
    TextView(this).apply {
      this.text = text
      setTextColor(palette.textMuted)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
      typeface = regularFont
      background = roundedRect(palette.chipBg, dpF(12), dp(1), palette.chipBorder)
      setPadding(dp(12), dp(10), dp(12), dp(10))
    }

  private fun helperCaption(text: String): TextView =
    TextView(this).apply {
      this.text = text
      setTextColor(palette.textMuted)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
      typeface = regularFont
    }

  private fun createChipFlow(): FlowLayout =
    FlowLayout(this, horizontalGap = dp(8), verticalGap = dp(8))

  private fun multiChip(label: String, selected: Boolean, onClick: () -> Unit) =
    createChip(if (selected) "✓ $label" else label, selected, onClick)

  private fun createChip(label: String, selected: Boolean, onClick: () -> Unit): TextView =
    TextView(this).apply {
      text = label
      gravity = Gravity.CENTER_VERTICAL
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f)
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
      setPadding(dp(14), dp(8), dp(14), dp(8))
      minHeight = dp(36)
      isClickable = true
      isFocusable = true
      styleChipView(this, selected)
      setOnClickListener { onClick() }
    }

  private fun styleChipView(chip: TextView, selected: Boolean) {
    chip.isSelected = selected
    if (selected) {
      chip.setTextColor(palette.chipSelectedText)
      chip.typeface = boldFont
      chip.background = rippleRounded(
        palette.chipSelectedBg,
        dpF(999),
        dp(1),
        palette.chipSelectedBorder,
      )
    } else {
      chip.setTextColor(palette.chipText)
      chip.typeface = mediumFont
      chip.background = rippleRounded(
        palette.chipBg,
        dpF(999),
        dp(1),
        palette.chipBorder,
      )
    }
  }

  private fun createHostChip(
    label: String,
    online: Boolean,
    selected: Boolean,
    onClick: () -> Unit,
  ): LinearLayout {
    val chip = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(12), dp(8), dp(14), dp(8))
      minimumHeight = dp(36)
      isClickable = true
      isFocusable = true
      isSelected = selected
      background = if (selected) {
        rippleRounded(palette.chipSelectedBg, dpF(999), dp(1), palette.chipSelectedBorder)
      } else {
        rippleRounded(palette.chipBg, dpF(999), dp(1), palette.chipBorder)
      }
      setOnClickListener { onClick() }
    }

    val dot = View(this).apply {
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(if (online) palette.onlineDot else palette.offlineDot)
      }
    }
    chip.addView(dot, LinearLayout.LayoutParams(dp(8), dp(8)))

    val textView = TextView(this).apply {
      text = label
      setTextColor(if (selected) palette.chipSelectedText else palette.chipText)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f)
      typeface = if (selected) boldFont else mediumFont
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
    }
    chip.addView(
      textView,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.WRAP_CONTENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { marginStart = dp(7) },
    )
    return chip
  }

  private fun buildDivider(): View =
    View(this).apply {
      setBackgroundColor(palette.divider)
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(1))
    }

  private fun roundedRect(fill: Int, radius: Float, strokePx: Int, strokeColor: Int): Drawable =
    GradientDrawable().apply {
      shape = GradientDrawable.RECTANGLE
      cornerRadius = radius
      setColor(fill)
      if (strokePx > 0) {
        setStroke(strokePx, strokeColor)
      }
    }

  private fun rippleRounded(fill: Int, radius: Float, strokePx: Int, strokeColor: Int): Drawable {
    val content = roundedRect(fill, radius, strokePx, strokeColor)
    val mask = GradientDrawable().apply {
      shape = GradientDrawable.RECTANGLE
      cornerRadius = radius
      setColor(Color.WHITE)
    }
    return RippleDrawable(ColorStateList.valueOf(palette.ripple), content, mask)
  }

  private fun buildPalette(light: Boolean): Palette =
    if (light) {
      Palette(
        isLight = true,
        bg = Color.parseColor("#F3F4FA"),
        headerBg = Color.parseColor("#FFFFFF"),
        panel = Color.parseColor("#FFFFFF"),
        panelBorder = Color.parseColor("#E2E5F2"),
        previewWell = Color.parseColor("#E9ECF6"),
        previewWellBorder = Color.parseColor("#D5DAEC"),
        chipBg = Color.parseColor("#F4F5FB"),
        chipBorder = Color.parseColor("#D9DDF0"),
        chipText = Color.parseColor("#2B3250"),
        chipSelectedBg = Color.parseColor("#E7E0FF"),
        chipSelectedBorder = Color.parseColor("#7E69DE"),
        chipSelectedText = Color.parseColor("#2C1E74"),
        tabTrackBg = Color.parseColor("#EAECF6"),
        tabTrackBorder = Color.parseColor("#D9DDF0"),
        tabActiveBg = Color.parseColor("#FFFFFF"),
        tabActiveBorder = Color.parseColor("#C2B5F7"),
        tabActiveText = Color.parseColor("#35248A"),
        tabInactiveText = Color.parseColor("#5B6588"),
        inputBg = Color.parseColor("#F6F7FC"),
        inputBorder = Color.parseColor("#D2D7EC"),
        primaryBtnBg = Color.parseColor("#6452C9"),
        primaryBtnText = Color.parseColor("#FFFFFF"),
        secondaryBtnBg = Color.parseColor("#F4F5FB"),
        secondaryBtnBorder = Color.parseColor("#D6DAEC"),
        secondaryBtnText = Color.parseColor("#2D3554"),
        textPrimary = Color.parseColor("#13182E"),
        textSecondary = Color.parseColor("#555F82"),
        textMuted = Color.parseColor("#555F82"),
        divider = Color.parseColor("#E5E8F4"),
        accentSoftBg = Color.parseColor("#ECE7FF"),
        accentSoftText = Color.parseColor("#4B37AE"),
        onlineDot = Color.parseColor("#16A34A"),
        offlineDot = Color.parseColor("#94A3B8"),
        switchTrackOn = Color.parseColor("#6E5BD4"),
        switchThumbOn = Color.parseColor("#FFFFFF"),
        switchTrackOff = Color.parseColor("#CBD1E6"),
        switchThumbOff = Color.parseColor("#FFFFFF"),
        ripple = Color.parseColor("#246E5BD4"),
      )
    } else {
      Palette(
        isLight = false,
        bg = Color.parseColor("#0B0F1E"),
        headerBg = Color.parseColor("#0E1428"),
        panel = Color.parseColor("#141C34"),
        panelBorder = Color.parseColor("#242F56"),
        previewWell = Color.parseColor("#090D1A"),
        previewWellBorder = Color.parseColor("#202A4C"),
        chipBg = Color.parseColor("#1B2444"),
        chipBorder = Color.parseColor("#2B3762"),
        chipText = Color.parseColor("#D0D8F4"),
        chipSelectedBg = Color.parseColor("#B9A6FF"),
        chipSelectedBorder = Color.parseColor("#D2C6FF"),
        chipSelectedText = Color.parseColor("#120E28"),
        tabTrackBg = Color.parseColor("#131A31"),
        tabTrackBorder = Color.parseColor("#242F56"),
        tabActiveBg = Color.parseColor("#2B2552"),
        tabActiveBorder = Color.parseColor("#B9A6FF"),
        tabActiveText = Color.parseColor("#F2EEFF"),
        tabInactiveText = Color.parseColor("#9AA6CC"),
        inputBg = Color.parseColor("#10172D"),
        inputBorder = Color.parseColor("#2A3660"),
        primaryBtnBg = Color.parseColor("#B9A6FF"),
        primaryBtnText = Color.parseColor("#120E28"),
        secondaryBtnBg = Color.parseColor("#18203D"),
        secondaryBtnBorder = Color.parseColor("#2B3762"),
        secondaryBtnText = Color.parseColor("#D7DEF6"),
        textPrimary = Color.parseColor("#F2F5FF"),
        textSecondary = Color.parseColor("#9BA7CD"),
        textMuted = Color.parseColor("#717EA6"),
        divider = Color.parseColor("#1E2849"),
        accentSoftBg = Color.parseColor("#28224D"),
        accentSoftText = Color.parseColor("#CFC2FF"),
        onlineDot = Color.parseColor("#4ADE80"),
        offlineDot = Color.parseColor("#64748B"),
        switchTrackOn = Color.parseColor("#8E78EC"),
        switchThumbOn = Color.parseColor("#F5F2FF"),
        switchTrackOff = Color.parseColor("#253057"),
        switchThumbOff = Color.parseColor("#9BA7CD"),
        ripple = Color.parseColor("#33B9A6FF"),
      )
    }

  private fun parseDashboardData(json: JSONObject): DashboardData {
    val appLight = json.optBoolean("light", false)
    val hostsArr = json.optJSONArray("hosts") ?: return DashboardData(appLight, emptyList())
    val hosts = mutableListOf<HostInfo>()
    for (i in 0 until hostsArr.length()) {
      val hostObj = hostsArr.optJSONObject(i) ?: continue
      val id = hostObj.optNonNullString("id") ?: continue
      val name = hostObj.optNonNullString("name") ?: id
      val online = hostObj.optBoolean("online", false)

      val limits = mutableListOf<LimitInfo>()
      val limitsArr = hostObj.optJSONArray("limits")
      if (limitsArr != null) {
        for (j in 0 until limitsArr.length()) {
          val lim = limitsArr.optJSONObject(j) ?: continue
          val limId = lim.optNonNullString("id") ?: continue
          val provider = lim.optNonNullString("provider") ?: "Other"
          val label = lim.optNonNullString("label") ?: limId
          val remaining = lim.optFiniteDouble("remaining")
          val resetAt = if (lim.has("resetAt") && !lim.isNull("resetAt")) {
            lim.optLong("resetAt", -1L).takeIf { it > 0L }
          } else {
            null
          }
          val pace = lim.optNonNullString("pace")
          limits.add(LimitInfo(limId, provider, label, remaining, resetAt, pace))
        }
      }

      val items = mutableListOf<ItemInfo>()
      val itemsArr = hostObj.optJSONArray("items")
      if (itemsArr != null) {
        for (j in 0 until itemsArr.length()) {
          val item = itemsArr.optJSONObject(j) ?: continue
          val itemId = item.optNonNullString("id") ?: continue
          val itemKind = item.optNonNullString("kind") ?: ""
          val title = item.optNonNullString("title") ?: ""
          val project = item.optNonNullString("project")
          items.add(ItemInfo(itemId, itemKind, title, project))
        }
      }

      val metrics = linkedMapOf<String, Double>()
      val metricsObj = hostObj.optJSONObject("metrics")
      if (metricsObj != null) {
        for (key in METRIC_ORDER) {
          val value = metricsObj.optFiniteDouble(key)
          if (value != null) metrics[key] = value
        }
      }

      val disks = mutableListOf<DiskInfo>()
      val disksArr = hostObj.optJSONArray("disks")
      if (disksArr != null) {
        for (j in 0 until disksArr.length()) {
          val disk = disksArr.optJSONObject(j) ?: continue
          val diskId = disk.optNonNullString("id") ?: continue
          val freeLabel = disk.optNonNullString("free")
          disks.add(DiskInfo(diskId, freeLabel))
        }
      }

      hosts.add(HostInfo(id, name, online, limits, items, metrics, disks))
    }
    return DashboardData(appLight, hosts)
  }

  private fun formatProviderName(raw: String): String {
    val trimmed = raw.trim()
    if (trimmed.isEmpty()) return "Other"
    return if (trimmed == trimmed.lowercase(Locale.ROOT)) {
      trimmed.replaceFirstChar { ch -> ch.titlecase(Locale.ROOT) }
    } else {
      trimmed
    }
  }

  private fun formatLimitChipLabel(limit: LimitInfo): String {
    val name = limit.label.ifBlank { limit.id }
    val pct = limit.remaining?.takeIf { !it.isNaN() }?.roundToInt()
    return if (pct != null) "$name · $pct%" else name
  }

  private fun themeLabel(value: String?): String =
    when (value) {
      null -> "Inherit"
      "android" -> "Android"
      "app" -> "App"
      "midnight" -> "Midnight"
      "daylight" -> "Daylight"
      else -> value
    }

  private fun themeDescription(value: String?): String =
    when (value) {
      null -> "Follows your global widget default theme."
      "android" -> "Adapts to Android dynamic system colors."
      "app" -> if (dashboardData.appLight) {
        "Matches the app's active theme (currently light)."
      } else {
        "Matches the app's active theme (currently dark)."
      }
      "midnight" -> "Always uses the dark navy widget palette."
      "daylight" -> "Always uses the bright light widget palette."
      else -> ""
    }

  private fun layoutLabel(value: String?): String =
    when (value) {
      null -> "Inherit"
      "auto" -> "Auto"
      "compact" -> "Compact"
      "expanded" -> "Expanded"
      else -> value
    }

  private fun layoutDescription(value: String?): String =
    when (value) {
      null -> "Follows your global widget default layout."
      "auto" -> "Automatically fits content to the widget's resized dimensions."
      "compact" -> "Tighter rows to show more information in small cells."
      "expanded" -> "Roomier spacing with fuller labels and metrics."
      else -> ""
    }

  private fun categoryLabel(category: String): String =
    when (category) {
      "approval" -> "Approvals"
      "question" -> "Questions"
      "ballot" -> "Ballots"
      "failure" -> "Failures"
      "done" -> "Unread completions"
      else -> category
    }

  private fun metricLabel(metric: String): String =
    when (metric) {
      "cpu" -> "CPU"
      "ram" -> "RAM"
      "gpu" -> "GPU"
      "vram" -> "VRAM"
      else -> metric.uppercase(Locale.ROOT)
    }

  private fun resolveMode(rawKind: String?): WidgetMode =
    when (rawKind) {
      "limits" -> WidgetMode.LIMITS
      "attention" -> WidgetMode.ATTENTION
      "monitor" -> WidgetMode.MONITOR
      else -> WidgetMode.DEFAULTS
    }

  private fun dp(value: Int): Int =
    TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      resources.displayMetrics,
    ).roundToInt()

  private fun dpF(value: Int): Float =
    TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      resources.displayMetrics,
    )

  private fun JSONObject.optNonNullString(key: String): String? {
    if (!has(key) || isNull(key)) return null
    val raw = opt(key) as? String ?: return null
    return raw.trim().takeIf { it.isNotEmpty() }
  }

  private fun JSONArray.optNonNullString(index: Int): String? {
    if (isNull(index)) return null
    val raw = opt(index) as? String ?: return null
    return raw.trim().takeIf { it.isNotEmpty() }
  }

  private fun JSONObject.optFiniteDouble(key: String): Double? {
    if (!has(key) || isNull(key)) return null
    val raw = opt(key)
    val value = when (raw) {
      is Number -> raw.toDouble()
      is String -> raw.toDoubleOrNull()
      else -> null
    }
    return value?.takeIf { !it.isNaN() && !it.isInfinite() }
  }

  private class MaxHeightFrameLayout(
    context: Context,
    private val maxHeightPx: Int,
  ) : FrameLayout(context) {
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
      val mode = MeasureSpec.getMode(heightMeasureSpec)
      val size = MeasureSpec.getSize(heightMeasureSpec)
      val cappedHeightSpec = when (mode) {
        MeasureSpec.UNSPECIFIED -> MeasureSpec.makeMeasureSpec(maxHeightPx, MeasureSpec.AT_MOST)
        MeasureSpec.AT_MOST -> MeasureSpec.makeMeasureSpec(minOf(size, maxHeightPx), MeasureSpec.AT_MOST)
        else -> heightMeasureSpec
      }
      super.onMeasure(widthMeasureSpec, cappedHeightSpec)
    }
  }

  private class FlowLayout(
    context: Context,
    private val horizontalGap: Int,
    private val verticalGap: Int,
  ) : ViewGroup(context) {
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
      val widthMode = MeasureSpec.getMode(widthMeasureSpec)
      val widthLimit = if (widthMode == MeasureSpec.UNSPECIFIED) {
        Int.MAX_VALUE
      } else {
        MeasureSpec.getSize(widthMeasureSpec) - paddingLeft - paddingRight
      }

      var lineWidth = 0
      var lineHeight = 0
      var totalHeight = 0
      var maxLineWidth = 0

      val childWidthSpec = if (widthMode == MeasureSpec.UNSPECIFIED) {
        MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
      } else {
        MeasureSpec.makeMeasureSpec(max(0, widthLimit), MeasureSpec.AT_MOST)
      }
      val childHeightSpec = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)

      for (i in 0 until childCount) {
        val child = getChildAt(i)
        if (child.visibility == View.GONE) continue
        child.measure(childWidthSpec, childHeightSpec)
        val cw = child.measuredWidth
        val ch = child.measuredHeight

        if (lineWidth > 0 && lineWidth + horizontalGap + cw > widthLimit) {
          maxLineWidth = max(maxLineWidth, lineWidth)
          totalHeight += lineHeight + verticalGap
          lineWidth = cw
          lineHeight = ch
        } else {
          if (lineWidth > 0) lineWidth += horizontalGap
          lineWidth += cw
          lineHeight = max(lineHeight, ch)
        }
      }

      maxLineWidth = max(maxLineWidth, lineWidth)
      totalHeight += lineHeight

      val measuredW = resolveSize(maxLineWidth + paddingLeft + paddingRight, widthMeasureSpec)
      val measuredH = resolveSize(totalHeight + paddingTop + paddingBottom, heightMeasureSpec)
      setMeasuredDimension(measuredW, measuredH)
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
      val isRtl = layoutDirection == LAYOUT_DIRECTION_RTL
      val contentLeft = paddingLeft
      val contentRight = (r - l) - paddingRight
      val maxLineWidth = max(0, contentRight - contentLeft)

      var x = 0
      var y = paddingTop
      var lineHeight = 0

      for (i in 0 until childCount) {
        val child = getChildAt(i)
        if (child.visibility == View.GONE) continue
        val cw = child.measuredWidth
        val ch = child.measuredHeight

        if (x > 0 && x + horizontalGap + cw > maxLineWidth) {
          x = 0
          y += lineHeight + verticalGap
          lineHeight = 0
        } else if (x > 0) {
          x += horizontalGap
        }

        val childLeft = if (isRtl) contentRight - x - cw else contentLeft + x
        child.layout(childLeft, y, childLeft + cw, y + ch)
        x += cw
        lineHeight = max(lineHeight, ch)
      }
    }
  }

  companion object {

    private const val KIND_DEFAULTS = "defaults"

    private const val TAB_CONTENT = 0
    private const val TAB_APPEARANCE = 1

    private const val STATE_SETTINGS_JSON = "dashboard_config.settings_json"
    private const val STATE_ACTIVE_TAB = "dashboard_config.active_tab"
    private const val STATE_METRICS_CUSTOM = "dashboard_config.metrics_custom"
    private const val STATE_DRIVES_CUSTOM = "dashboard_config.drives_custom"
    private const val STATE_SCROLL_Y = "dashboard_config.scroll_y"

    private const val KEY_THEME = "theme"
    private const val KEY_LAYOUT = "layout"
    private const val KEY_HOST = "host"
    private const val KEY_BARS = "bars"
    private const val KEY_PACE = "pace"
    private const val KEY_TIMERS = "timers"
    private const val KEY_CATEGORIES = "categories"
    private const val KEY_PRIVATE = "private"
    private const val KEY_PROJECT = "project"
    private const val KEY_METRICS = "metrics"
    private const val KEY_DRIVES = "drives"

    private val THEME_VALUES = listOf("android", "app", "midnight", "daylight")
    private val LAYOUT_VALUES = listOf("auto", "compact", "expanded")
    private val CATEGORY_ORDER = listOf("approval", "question", "ballot", "failure", "done")
    private val METRIC_ORDER = listOf("cpu", "ram", "gpu", "vram")
  }
}
