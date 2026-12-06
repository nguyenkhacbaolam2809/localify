import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isTracksListPayload,
  isYtHealthPayload,
  readJsonResponse,
} from '../src/utils/api.js';
import { isSortBy, parseTabFromPathname, tabToPathname } from '../src/utils/routing.js';
import { createShuffledOrder } from '../src/utils/shuffle.js';

describe('SPA URL routing helpers', () => {
  it('parses and serializes every ActiveTab route cleanly', () => {
    assert.deepEqual(parseTabFromPathname('/'), { kind: 'library' });
    assert.deepEqual(parseTabFromPathname('/library'), { kind: 'library' });
    assert.deepEqual(parseTabFromPathname('/artists'), { kind: 'artists' });
    assert.deepEqual(parseTabFromPathname('/albums'), { kind: 'albums' });
    assert.deepEqual(parseTabFromPathname('/recent'), { kind: 'recent' });
    assert.deepEqual(parseTabFromPathname('/folders'), { kind: 'folders' });
    assert.deepEqual(parseTabFromPathname('/youtube'), { kind: 'youtube' });
    assert.deepEqual(parseTabFromPathname('/smart/favorites'), {
      kind: 'smart',
      smartKind: 'favorites',
    });
    assert.deepEqual(parseTabFromPathname('/smart/most-played'), {
      kind: 'smart',
      smartKind: 'most-played',
    });
    assert.deepEqual(parseTabFromPathname('/smart/recently-added'), {
      kind: 'smart',
      smartKind: 'recently-added',
    });
    assert.deepEqual(parseTabFromPathname('/playlists/42'), {
      kind: 'playlist',
      playlistId: 42,
    });

    // Invalid paths gracefully fall back to library
    assert.deepEqual(parseTabFromPathname('/playlists/abc'), { kind: 'library' });
    assert.deepEqual(parseTabFromPathname('/smart/invalid'), { kind: 'library' });
    assert.deepEqual(parseTabFromPathname('/unknown/path'), { kind: 'library' });

    assert.equal(tabToPathname({ kind: 'library' }), '/');
    assert.equal(tabToPathname({ kind: 'folders' }), '/folders');
    assert.equal(tabToPathname({ kind: 'smart', smartKind: 'favorites' }), '/smart/favorites');
    assert.equal(tabToPathname({ kind: 'playlist', playlistId: 7 }), '/playlists/7');
  });

  it('narrows sort options safely without unsafe casts', () => {
    assert.equal(isSortBy('title'), true);
    assert.equal(isSortBy('plays'), true);
    assert.equal(isSortBy('recent'), true);
    assert.equal(isSortBy('bogus'), false);
  });
});

describe('Fisher-Yates shuffle order', () => {
  it('visits every index once per cycle with currentIndex first', () => {
    const order = createShuffledOrder(8, 3);
    assert.equal(order.length, 8);
    assert.equal(order[0], 3);
    assert.deepEqual([...order].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('avoids repeating avoidFirstIndex at position 0 on reshuffle when length > 1', () => {
    // Deterministic randomFn that always picks 0
    const order = createShuffledOrder(5, -1, 0, () => 0);
    assert.equal(order.length, 5);
    assert.notEqual(order[0], 0);
    assert.deepEqual([...order].sort((a, b) => a - b), [0, 1, 2, 3, 4]);
  });
});

describe('API runtime validation helpers', () => {
  it('validates payloads and rejects malformed server responses', async () => {
    const validRes = new Response(
      JSON.stringify({ ytDlp: true, ffmpeg: true, ytDlpVersion: '2025.01', ready: true }),
      { status: 200 },
    );
    const health = await readJsonResponse(validRes, isYtHealthPayload);
    assert.equal(health.ready, true);

    const malformedRes = new Response(JSON.stringify({ tracks: 'not-an-array', total: 0 }), {
      status: 200,
    });
    await assert.rejects(() => readJsonResponse(malformedRes, isTracksListPayload), /không hợp lệ/);
  });
});
