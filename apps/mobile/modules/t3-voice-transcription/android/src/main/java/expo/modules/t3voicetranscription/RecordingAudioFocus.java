package expo.modules.t3voicetranscription;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;

final class RecordingAudioFocus {
  private final AudioManager.OnAudioFocusChangeListener listener = change -> {};
  private Runnable abandon;

  @SuppressWarnings("deprecation")
  synchronized void request(Context context) {
    if (abandon != null) return;
    AudioManager audio = context.getSystemService(AudioManager.class);
    if (audio == null) return;
    int gain = AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE;
    if (Build.VERSION.SDK_INT >= 26) {
      AudioFocusRequest request = new AudioFocusRequest.Builder(gain)
          .setAudioAttributes(new AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_ASSISTANT)
              .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
              .build())
          .setOnAudioFocusChangeListener(listener)
          .build();
      if (audio.requestAudioFocus(request) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
        abandon = () -> audio.abandonAudioFocusRequest(request);
      }
    } else if (audio.requestAudioFocus(listener, AudioManager.STREAM_MUSIC, gain)
        == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
      abandon = () -> audio.abandonAudioFocus(listener);
    }
  }

  synchronized void release() {
    if (abandon == null) return;
    Runnable cleanup = abandon;
    abandon = null;
    cleanup.run();
  }
}
