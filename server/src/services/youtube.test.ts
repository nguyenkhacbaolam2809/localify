import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseYtProgressLine,
  parseYtSearchOutput,
  validateYouTubeUrl,
} from './youtube.js';

describe('youtube parsers and validators', () => {
  it('parses yt-dlp flat-playlist JSON lines and skips invalid lines', () => {
    const raw = [
      'not json',
      JSON.stringify({
        id: 'abc123',
        title: 'Lofi 10 Seconds',
        uploader: 'Chill Channel',
        duration: 10,
        thumbnails: [{ url: 'https://i.ytimg.com/vi/abc123/default.jpg' }],
        url: 'https://www.youtube.com/watch?v=abc123',
      }),
      JSON.stringify({
        id: 'xyz789',
        title: 'Ambient Beat',
        channel: 'Audio Lab',
        duration: null,
      }),
    ].join('\n');

    const results = parseYtSearchOutput(raw);
    assert.equal(results.length, 2);
    assert.deepEqual(results[0], {
      id: 'abc123',
      title: 'Lofi 10 Seconds',
      channel: 'Chill Channel',
      duration: 10,
      thumbnail: 'https://i.ytimg.com/vi/abc123/default.jpg',
      url: 'https://www.youtube.com/watch?v=abc123',
    });
    assert.deepEqual(results[1], {
      id: 'xyz789',
      title: 'Ambient Beat',
      channel: 'Audio Lab',
      duration: 0,
      thumbnail: 'https://i.ytimg.com/vi/xyz789/hqdefault.jpg',
      url: 'https://www.youtube.com/watch?v=xyz789',
    });
  });

  it('parses yt-dlp --newline progress percentages and processing lines', () => {
    assert.deepEqual(
      parseYtProgressLine('[download]  45.2% of ~  3.24MiB at  1.50MiB/s ETA 00:01'),
      { progress: 45.2, status: 'downloading' },
    );

    assert.deepEqual(
      parseYtProgressLine('[download] 100% of    3.10MiB in 00:00:02 at 1.55MiB/s'),
      { progress: 100, status: 'downloading' },
    );

    assert.deepEqual(
      parseYtProgressLine('[download] Destination: /music/Lofi Beat.webm'),
      { status: 'downloading', destinationPath: '/music/Lofi Beat.webm' },
    );

    assert.deepEqual(
      parseYtProgressLine('[ExtractAudio] Destination: /music/Lofi Beat.mp3'),
      { status: 'processing', destinationPath: '/music/Lofi Beat.mp3' },
    );

    assert.deepEqual(parseYtProgressLine('[EmbedThumbnail] ffmpeg: Adding thumbnail'), {
      status: 'processing',
      destinationPath: undefined,
    });
  });

  it('validates YouTube URLs safely', () => {
    assert.equal(
      validateYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    );
    assert.equal(
      validateYouTubeUrl('https://youtu.be/dQw4w9WgXcQ'),
      'https://youtu.be/dQw4w9WgXcQ',
    );
    assert.equal(validateYouTubeUrl('https://evil.example.com/watch?v=1'), null);
    assert.equal(validateYouTubeUrl('file:///etc/passwd'), null);
    assert.equal(validateYouTubeUrl('not-a-url'), null);
  });
});
