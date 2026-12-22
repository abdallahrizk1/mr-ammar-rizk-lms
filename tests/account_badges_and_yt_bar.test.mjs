import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const root = process.cwd();
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function transpileTsModule(relPath) {
  const source = read(relPath);
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;

  const mod = { exports: {} };
  const customRequire = (spec) => {
    if (spec === 'react') {
      return {
        useState: (v) => [v, () => {}],
        useEffect: () => {},
        useCallback: (fn) => fn,
        useMemo: (fn) => fn(),
        useRef: (v) => ({ current: v }),
      };
    }
    return require(spec);
  };
  vm.runInNewContext(transpiled, {
    exports: mod.exports,
    module: mod,
    require: customRequire,
    console,
  });
  return mod.exports;
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    dump: () => Object.fromEntries(map.entries()),
  };
}

const plain = (v) => JSON.parse(JSON.stringify(v));

test('Account Tab Unread Logic: behaves like unread messages — clears immediately on entering tab and re-alerts only for new items', () => {
  const mod = transpileTsModule('src/features/account/account-tab-unread.ts');
  const storage = createMemoryStorage();

  const initialIds = {
    comprehensive: [],
    quizzes: ['q-1'],
    homework: ['h-1'],
    watch_history: ['w-1'],
    mistakes: ['m-1', 'm-2', 'm-3'],
  };

  // 1. First visit on default 'profile' tab -> all sections show unread counts
  const seen0 = mod.readSeenAccountTabs('student-a', storage);
  const counts0 = mod.computeAccountTabUnreadCounts(initialIds, seen0, 'profile');
  assert.deepEqual(plain(counts0), { comprehensive: 0, quizzes: 1, homework: 1, watch_history: 1, mistakes: 3 });

  // 2. Entering 'quizzes' marks q-1 as seen -> badge drops to 0 immediately
  const seenAfterQuizzes = mod.reconcileSeenAccountTabs(seen0, initialIds, 'quizzes');
  mod.writeSeenAccountTabs('student-a', seenAfterQuizzes, storage);
  assert.deepEqual(
    plain(mod.computeAccountTabUnreadCounts(initialIds, seenAfterQuizzes, 'quizzes')),
    { comprehensive: 0, quizzes: 0, homework: 1, watch_history: 1, mistakes: 3 }
  );

  // 3. Leaving 'quizzes' to 'security' or reloading preserves quizzes badge = 0
  const reloadedSeen = mod.readSeenAccountTabs('student-a', storage);
  assert.deepEqual(
    plain(mod.computeAccountTabUnreadCounts(initialIds, reloadedSeen, 'security')),
    { comprehensive: 0, quizzes: 0, homework: 1, watch_history: 1, mistakes: 3 }
  );

  // 4. A brand-new quiz attempt arrives -> only the 1 unseen item is counted (not total 2)
  const withNewQuiz = { ...initialIds, quizzes: ['q-2', 'q-1'] };
  assert.deepEqual(
    plain(mod.computeAccountTabUnreadCounts(withNewQuiz, reloadedSeen, 'security')),
    { comprehensive: 0, quizzes: 1, homework: 1, watch_history: 1, mistakes: 3 }
  );

  // 5. Entering 'mistakes', solving m-1 (pruned from seen), then getting m-1 wrong again -> alerts as 1 new unread
  const seenAfterMistakes = mod.reconcileSeenAccountTabs(reloadedSeen, initialIds, 'mistakes');
  assert.equal(mod.computeAccountTabUnreadCounts(initialIds, seenAfterMistakes, 'profile').mistakes, 0);

  const afterSolvingOne = { ...initialIds, mistakes: ['m-2', 'm-3'] };
  const prunedSeen = mod.reconcileSeenAccountTabs(seenAfterMistakes, afterSolvingOne, 'mistakes');
  assert.deepEqual(plain(prunedSeen.mistakes), ['m-2', 'm-3']);

  const reMistake = { ...initialIds, mistakes: ['m-1', 'm-2', 'm-3'] };
  assert.equal(mod.computeAccountTabUnreadCounts(reMistake, prunedSeen, 'profile').mistakes, 1);

  // 6. Per-student isolation: student-b has independent unread state
  const studentBSeen = mod.readSeenAccountTabs('student-b', storage);
  assert.deepEqual(
    plain(mod.computeAccountTabUnreadCounts(initialIds, studentBSeen, 'profile')),
    { comprehensive: 0, quizzes: 1, homework: 1, watch_history: 1, mistakes: 3 }
  );

  // 7. Corrupted storage JSON never throws
  storage.setItem(mod.getAccountSeenStorageKey('broken-user'), '{not-valid-json');
  assert.deepEqual(plain(mod.readSeenAccountTabs('broken-user', storage)), plain(mod.EMPTY_SEEN_TABS));
});

test('Account Page & MobileAccountTabs wire unseen badges and hide badges on active tab', () => {
  const accountPage = read('src/app/(student)/account/page.tsx');
  const mobileTabs = read('src/features/account/MobileAccountTabs.tsx');

  assert.match(accountPage, /useAccountTabUnread/);
  assert.match(accountPage, /badge:\s*unreadCounts\.quizzes/);
  assert.match(accountPage, /badge:\s*unreadCounts\.homework/);
  assert.match(accountPage, /badge:\s*unreadCounts\.watch_history/);
  assert.match(accountPage, /badge:\s*unreadCounts\.mistakes/);
  assert.match(accountPage, /!isActive\s*&&\s*typeof tab\.badge === 'number'\s*&&\s*tab\.badge > 0/);
  assert.match(accountPage, /markTabSeen\(id\)/);

  assert.match(mobileTabs, /!isActive\s*&&\s*typeof tab\.badge === 'number'\s*&&\s*tab\.badge > 0/);
  assert.match(mobileTabs, /totalUnread/);
});

test('YouTubeUnlistedPlayer omits redundant external -10s/+10s/speed buttons while keeping watch link and manual complete', () => {
  const ytPlayer = read('src/features/video-player/YouTubeUnlistedPlayer.tsx');
  const ytBridge = read('src/features/video-player/useYouTubePlayerBridge.ts');

  assert.ok(!ytPlayer.includes('-10s'), 'YouTubeUnlistedPlayer must not render external -10s button');
  assert.ok(!ytPlayer.includes('+10s'), 'YouTubeUnlistedPlayer must not render external +10s button');
  assert.ok(!ytPlayer.includes('YT_QUICK_SPEEDS'), 'YouTubeUnlistedPlayer must not render external speed selector bar');
  assert.ok(!ytPlayer.includes('skipCoalesced'), 'YouTubeUnlistedPlayer must not reference skipCoalesced');
  assert.ok(!ytPlayer.includes('changeSpeedSafe'), 'YouTubeUnlistedPlayer must not reference changeSpeedSafe');

  assert.ok(ytPlayer.includes('مشاهدة على يوتيوب (غير مدرج)'), 'YouTube external watch link must remain');
  assert.ok(ytPlayer.includes('أتممت المشاهدة'), 'Manual completion button must remain');
  assert.ok(ytBridge.includes('controls: 1'), 'Native YouTube controls must remain enabled');
  assert.ok(ytBridge.includes('onPlaybackRateChange'), 'Native YouTube speed preference persistence must remain');
});
