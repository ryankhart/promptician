package expo.modules.t3voicetranscription

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.media.MediaCodec
import android.media.MediaFormat

import android.text.TextUtils
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import kotlinx.coroutines.*
import kotlinx.coroutines.channels.Channel
import okhttp3.*
import okio.ByteString
import org.json.JSONObject

private const val HZ = 24000
private fun stamp() = SimpleDateFormat("EEE MMM dd yyyy HH:mm:ss 'GMT+0000 (Coordinated Universal Time)'", Locale.US)
  .apply { timeZone = TimeZone.getTimeZone("UTC") }.format(Date())

internal class DirectEdge(private val scope: CoroutineScope) {
  private val client by lazy { OkHttpClient.Builder().retryOnConnectionFailure(false).build() }
  private val readings = ConcurrentHashMap<String, Reading>()
  private var standby: Link? = null

  private inner class Link(url: String) : WebSocketListener() {
    val opened = CompletableDeferred<Unit>()
    val audio = Channel<ByteArray>(1024)
    val words = ConcurrentLinkedQueue<Pair<Long, String>>()
    val socket: WebSocket
    init {
      require(url.startsWith("wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?"))
      socket = client.newWebSocket(Request.Builder().url(url)
        .header("Origin", "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold")
        .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0")
        .header("Cookie","muid=" + UUID.randomUUID().toString().replace("-", "").uppercase() + ";")
        .build(), this)
    }
    override fun onOpen(ws: WebSocket, response: Response) {
      ws.send("X-Timestamp:${stamp()}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n" +
        """{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"true"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}""" + "\r\n")
      opened.complete(Unit)
    }
    override fun onMessage(ws: WebSocket, text: String) {
      val path = text.substringBefore("\r\n\r\n")
      if (path.contains("Path:turn.end")) { audio.close(); ws.close(1000, null); return }
      if (!path.contains("Path:audio.metadata")) return
      runCatching {
        val entries = JSONObject(text.substringAfter("\r\n\r\n")).getJSONArray("Metadata")
        for (i in 0 until entries.length()) {
          val item = entries.getJSONObject(i)
          if (item.optString("Type") != "WordBoundary") continue
          val data = item.getJSONObject("Data")
          words.add(data.getLong("Offset") / 10000 to data.getJSONObject("text").getString("Text"))
        }
      }
    }
    override fun onMessage(ws: WebSocket, bytes: ByteString) {
      if (bytes.size < 2) return
      val offset = 2 + (bytes[0].toInt() and 255) * 256 + (bytes[1].toInt() and 255)
      if (offset >= bytes.size || !bytes.substring(2,offset).utf8().contains("Path:audio")) return
      if (!audio.trySend(bytes.substring(offset).toByteArray()).isSuccess) fail()
    }
    override fun onClosing(ws: WebSocket, code: Int, reason: String) { ws.close(1000, null); fail() }
    override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) = fail()
    fun fail() {
      val error = IOException("Edge stream closed")
      opened.completeExceptionally(error)
      audio.close(error)
    }
    fun close() { socket.cancel(); fail() }
  }

  @Synchronized fun warm(url: String) {
    if (standby != null) return
    val link = Link(url)
    standby = link
    scope.launch {
      delay(8000)
      synchronized(this@DirectEdge) { if (standby === link) { standby = null; link.close() } }
    }
  }
  @Synchronized private fun take(url: String): Link {
    val link = standby
    standby = null
    return link ?: Link(url)
  }
  private inner class Reading(val link: Link) {
    val ready = CompletableDeferred<Unit>()
    val start = CompletableDeferred<Unit>()
    @Volatile var playing = false
    @Volatile var done = false
    @Volatile var error = false
    @Volatile var track: AudioTrack? = null
    var job: Job? = null
    @Synchronized fun play(value: Boolean) {
      playing = value
      if (value) { start.complete(Unit); track?.play() } else track?.pause()
    }
    fun close() { play(false); job?.cancel(); link.close(); ready.cancel() }

    suspend fun decode() {
      val decoder = MediaCodec.createDecoderByType("audio/mpeg")
      try {
        decoder.configure(MediaFormat.createAudioFormat("audio/mpeg", HZ, 1), null, null, 0)
        decoder.start()
        var pending = withTimeout(3500) { link.audio.receive() }
        ready.complete(Unit)
        start.await()
        val output = AudioTrack.Builder().setAudioAttributes(AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
          .setAudioFormat(AudioFormat.Builder().setSampleRate(HZ).setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
          .setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
          .setBufferSizeInBytes(maxOf(5760, AudioTrack.getMinBufferSize(HZ, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT))).build()
        synchronized(this) { track = output; if (playing) output.play() }
        val info = MediaCodec.BufferInfo()
        var frames = 0L
        var samples = 0L
        var eos = false
        // Edge's fixed 48 kbps MPEG-2 Layer III format has 144 bytes per 24 ms frame.
        while (currentCoroutineContext().isActive) {
          if (!playing) { delay(12); continue }
          if (!eos) {
            val input = decoder.dequeueInputBuffer(1000)
            if (input >= 0) {
              while (pending.size < 144) {
                val next = withTimeout(15000) { link.audio.receiveCatching() }
                next.exceptionOrNull()?.let { throw it }
                if (next.isClosed) { eos = true; break }
                pending += next.getOrThrow()
              }
              if (eos) decoder.queueInputBuffer(input,0,0,frames * 24000,MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              else {
                require(pending[0].toInt() == -1)
                decoder.getInputBuffer(input)!!.put(pending,0,144)
                decoder.queueInputBuffer(input,0,144,frames++ * 24000,0)
                pending = pending.copyOfRange(144,pending.size)
              }
            }
          }
          val index = decoder.dequeueOutputBuffer(info, 2000)
          if (index >= 0) {
            val pcm = decoder.getOutputBuffer(index)!!
            while (pcm.hasRemaining()) {
              currentCoroutineContext().ensureActive()
              val written = output.write(pcm,pcm.remaining(),AudioTrack.WRITE_NON_BLOCKING)
              check(written >= 0)
              if (written == 0) delay(5) else samples += written / 2
            }
            decoder.releaseOutputBuffer(index,false)
            if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
          }
        }
        while (output.playbackHeadPosition < samples) delay(10)
        done = true
      } finally {
        synchronized(this) { track?.release(); track = null }
        decoder.release()
      }
    }
  }

  suspend fun prepare(id: String, url: String, voice: String, rate: String, text: String) {
    require(text.length in 1..2000)
    val link = take(url)
    val reading = Reading(link)
    readings.put(id,reading)?.close()
    reading.job = scope.launch {
      try {
        withTimeout(2000) { link.opened.await() }
        val request = UUID.randomUUID().toString().replace("-","")
        val body = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='${TextUtils.htmlEncode(voice)}'><prosody pitch='+0Hz' rate='${TextUtils.htmlEncode(rate)}' volume='+0%'>${TextUtils.htmlEncode(text)}</prosody></voice></speak>"
        check(link.socket.send("X-RequestId:$request\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${stamp()}Z\r\nPath:ssml\r\n\r\n$body"))
        reading.decode()
      } catch (e: Exception) {
        reading.error = true
        reading.ready.completeExceptionally(IOException("Edge speech unavailable"))
      } finally { link.close() }
    }
    try { reading.ready.await() } catch (e: Exception) { stop(id); throw e }
  }
  fun play(id: String, value: Boolean) { readings[id]?.play(value) }
  fun state(id: String): String {
    val reading = readings[id] ?: return "error"
    if (reading.error) return "error"
    if (reading.done) return "done"
    val head = synchronized(reading) { reading.track?.playbackHeadPosition ?: 0 }
    if (head <= 0) return "[]"
    val clock = head * 1000L / HZ
    val result = org.json.JSONArray()
    while ((reading.link.words.peek()?.first ?: Long.MAX_VALUE) <= clock) {
      result.put(reading.link.words.poll()?.second)
    }
    return result.toString()
  }
  fun stop(id: String) { readings.remove(id)?.close() }
  @Synchronized fun destroy() { standby?.close(); standby=null; readings.keys.forEach(::stop) }
}
