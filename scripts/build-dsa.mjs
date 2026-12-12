// Builds data/dsa.json from public LeetCode + NeetCode data.
// Run by .github/workflows/update-dsa.yml every 6 hours, or locally: node scripts/build-dsa.mjs
// No dependencies; works on Node 16+.
import https from 'node:https';
import fs from 'node:fs';

const LC_USER = 'tanvi325';
const NC_REPO = 'Tanu1007/neetcode-submissions';          // NeetCode "GitHub Sync" repo
const NC_DIR = 'Data Structures & Algorithms/';
const PROBLEMS_URL = 'https://raw.githubusercontent.com/neetcode-gh/leetcode/main/.problemSiteData.json';
const OUT = 'data/dsa.json';

// NeetCode site slug -> LeetCode slug, where the names differ.
const ALIAS = {
  'anagram-groups':'group-anagrams','binary-tree-diameter':'diameter-of-binary-tree',
  'binary-tree-from-preorder-and-inorder-traversal':'construct-binary-tree-from-preorder-and-inorder-traversal',
  'buy-and-sell-crypto':'best-time-to-buy-and-sell-stock','combination-target-sum':'combination-sum',
  'combination-target-sum-ii':'combination-sum-ii','combinations-of-a-phone-number':'letter-combinations-of-a-phone-number',
  'count-connected-components':'number-of-connected-components-in-an-undirected-graph','count-number-of-islands':'number-of-islands',
  'depth-of-binary-tree':'maximum-depth-of-binary-tree','design-twitter-feed':'design-twitter',
  'design-word-search-data-structure':'design-add-and-search-words-data-structure','duplicate-integer':'contains-duplicate',
  'eating-bananas':'koko-eating-bananas','find-median-in-a-data-stream':'find-median-from-data-stream',
  'find-target-in-rotated-sorted-array':'search-in-rotated-sorted-array','implement-prefix-tree':'implement-trie-prefix-tree',
  'insert-new-interval':'insert-interval','invert-a-binary-tree':'invert-binary-tree','is-anagram':'valid-anagram',
  'is-palindrome':'valid-palindrome','islands-and-treasure':'walls-and-gates',
  'kth-largest-integer-in-a-stream':'kth-largest-element-in-a-stream','kth-smallest-integer-in-bst':'kth-smallest-element-in-a-bst',
  'level-order-traversal-of-binary-tree':'binary-tree-level-order-traversal','linked-list-cycle-detection':'linked-list-cycle',
  'longest-substring-without-duplicates':'longest-substring-without-repeating-characters',
  'lowest-common-ancestor-in-binary-search-tree':'lowest-common-ancestor-of-a-binary-search-tree',
  'max-water-container':'container-with-most-water','meeting-schedule':'meeting-rooms','meeting-schedule-ii':'meeting-rooms-ii',
  'merge-two-sorted-linked-lists':'merge-two-sorted-lists','minimum-stack':'min-stack',
  'products-of-array-discluding-self':'product-of-array-except-self','reverse-a-linked-list':'reverse-linked-list',
  'rotting-fruit':'rotting-oranges','same-binary-tree':'same-tree','search-2d-matrix':'search-a-2d-matrix',
  'search-for-word':'word-search','string-encode-and-decode':'encode-and-decode-strings',
  'subtree-of-a-binary-tree':'subtree-of-another-tree','task-scheduling':'task-scheduler','three-integer-sum':'3sum',
  'top-k-elements-in-list':'top-k-frequent-elements','two-integer-sum':'two-sum','two-integer-sum-ii':'two-sum-ii-input-array-is-sorted',
  'valid-binary-search-tree':'validate-binary-search-tree','valid-tree':'graph-valid-tree','validate-parentheses':'valid-parentheses',
};

function request(url, {method='GET', headers={}, body}={}) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, {method, headers:{'User-Agent':'portfolio-dsa-sync', ...headers}}, res => {
      let d=''; res.on('data', c => d+=c);
      res.on('end', () => res.statusCode < 300 ? resolve(d) : reject(new Error(`${url} -> HTTP ${res.statusCode}`)));
    });
    req.on('error', reject); req.setTimeout(20000, () => req.destroy(new Error('timeout')));
    if (body) req.write(body); req.end();
  });
}
const getJSON = async (u, h) => JSON.parse(await request(u, {headers:h}));
const lc = async query => JSON.parse(await request('https://leetcode.com/graphql', {method:'POST',
  headers:{'Content-Type':'application/json','Referer':'https://leetcode.com'}, body:JSON.stringify({query})})).data;

const words = s => s.toLowerCase().replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(w => w && !['a','an','the','of','in','ii','iii'].includes(w));

const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT,'utf8')) : null;
const out = { updated: new Date().toISOString(), sources: {} };

// ---- problem catalogue (NeetCode's public list: pattern + difficulty + LeetCode slug)
const catalogue = (await getJSON(PROBLEMS_URL)).filter(p => p.pattern !== 'JavaScript');
const bySlug = new Map(catalogue.map(p => [p.link.replace(/\/$/,''), p]));
const ROADMAP = ['Arrays & Hashing','Two Pointers','Stack','Binary Search','Sliding Window','Linked List','Trees','Tries',
  'Heap / Priority Queue','Backtracking','Graphs','Advanced Graphs','1-D Dynamic Programming','2-D Dynamic Programming',
  'Greedy','Intervals','Math & Geometry','Bit Manipulation'];
function match(ncSlug) {
  const s = ALIAS[ncSlug] || ncSlug;
  if (bySlug.has(s)) return bySlug.get(s);
  // fallback: best word overlap with a problem title (for NeetCode names not in ALIAS yet)
  const w = new Set(words(ncSlug.replace(/-/g,' '))); let best=null, score=0;
  for (const p of catalogue) { const pw = words(p.problem); const inter = pw.filter(x => w.has(x)).length;
    const j = inter / (new Set([...pw, ...w]).size); if (j > score) { score=j; best=p; } }
  return score >= 0.5 ? best : null;
}

// ---- NeetCode: solved problems from the GitHub Sync repo
try {
  const auth = process.env.GITHUB_TOKEN ? {Authorization:`Bearer ${process.env.GITHUB_TOKEN}`} : {};
  const tree = (await getJSON(`https://api.github.com/repos/${NC_REPO}/git/trees/HEAD?recursive=1`, auth)).tree;
  const slugs = [...new Set(tree.filter(t => t.type==='tree' && t.path.startsWith(NC_DIR) && t.path.split('/').length===2).map(t => t.path.split('/')[1]))];
  const problems=[], unmatched=[];
  for (const s of slugs) { const p = match(s); if (p) problems.push({nc:s, lc:p.link.replace(/\/$/,''), title:p.problem, pattern:p.pattern, difficulty:p.difficulty, core:!!p.neetcode150});
    else unmatched.push(s); }
  out.neetcode = { profile:'https://neetcode.io/user/WildGungan375', solved: slugs.length, problems, unmatched };
  out.sources.neetcode = 'ok';
} catch (e) { console.error('NeetCode:', e.message); out.neetcode = prev?.neetcode; out.sources.neetcode = 'cached'; }

// ---- LeetCode: public profile stats + recent accepted submissions
try {
  const d = await lc(`query{
    allQuestionsCount{difficulty count}
    matchedUser(username:"${LC_USER}"){ profile{ranking}
      submitStatsGlobal{acSubmissionNum{difficulty count}}
      tagProblemCounts{advanced{tagName problemsSolved} intermediate{tagName problemsSolved} fundamental{tagName problemsSolved}} }
    recentAcSubmissionList(username:"${LC_USER}",limit:20){title titleSlug timestamp}
    userContestRanking(username:"${LC_USER}"){rating attendedContestsCount topPercentage} }`);
  const tot = Object.fromEntries(d.allQuestionsCount.map(x => [x.difficulty, x.count]));
  const ac = Object.fromEntries(d.matchedUser.submitStatsGlobal.acSubmissionNum.map(x => [x.difficulty, x.count]));
  const t = d.matchedUser.tagProblemCounts;
  const recent = d.recentAcSubmissionList.map(r => ({title:r.title, slug:r.titleSlug, ts:+r.timestamp}));
  // the public API only shows the last 20 accepted problems, so remember every one we have ever seen
  const known = [...new Set([...(prev?.leetcode?.known || []), ...recent.map(r => r.slug)])];
  out.leetcode = { profile:`https://leetcode.com/u/${LC_USER}/`, solved: ac.All, ranking: d.matchedUser.profile.ranking,
    byDiff: Object.fromEntries(['Easy','Medium','Hard'].map(k => [k, {solved:ac[k]||0, total:tot[k]||0}])),
    tags: [...t.fundamental, ...t.intermediate, ...t.advanced].map(x => ({tag:x.tagName, count:x.problemsSolved})).sort((a,b) => b.count-a.count),
    contest: d.userContestRanking, recent, known };
  out.sources.leetcode = 'ok';
} catch (e) { console.error('LeetCode:', e.message); out.leetcode = prev?.leetcode; out.sources.leetcode = 'cached'; }

// ---- combine: one set of unique problems per roadmap topic
const ncSet = new Set((out.neetcode?.problems || []).map(p => p.lc));
const lcKnown = (out.leetcode?.known || []).map(s => bySlug.get(s)).filter(Boolean);
const all = new Map();
for (const p of out.neetcode?.problems || []) all.set(p.lc, {...p, via:'neetcode'});
for (const p of lcKnown) { const s = p.link.replace(/\/$/,''); if (!all.has(s)) all.set(s, {lc:s, title:p.problem, pattern:p.pattern, difficulty:p.difficulty, core:!!p.neetcode150, via:'leetcode'}); }
const core = catalogue.filter(p => p.neetcode150);
out.topics = ROADMAP.map(name => {
  const solved = [...all.values()].filter(p => p.pattern === name);
  const diff = k => ({solved: solved.filter(p => p.core && p.difficulty===k).length, total: core.filter(p => p.pattern===name && p.difficulty===k).length});
  return { name, core: core.filter(p => p.pattern===name).length, coreSolved: solved.filter(p => p.core).length,
    beyond: solved.filter(p => !p.core).length, fromLeetCodeOnly: solved.filter(p => p.via==='leetcode').length,
    byDiff: {Easy:diff('Easy'), Medium:diff('Medium'), Hard:diff('Hard')}, problems: solved.map(p => p.title) };
});
const coreAll = k => ({solved: out.topics.reduce((a,t) => a + t.byDiff[k].solved, 0), total: out.topics.reduce((a,t) => a + t.byDiff[k].total, 0)});
out.core = { name:'NeetCode 150', solved: out.topics.reduce((a,t) => a+t.coreSolved, 0), total: core.length,
  byDiff: {Easy:coreAll('Easy'), Medium:coreAll('Medium'), Hard:coreAll('Hard')} };
out.uniqueTracked = all.size;

// keep the old timestamp when nothing changed, so the workflow only commits real updates
const strip = o => JSON.stringify({...o, updated: undefined});
if (prev && strip(prev) === strip(out)) out.updated = prev.updated;
fs.mkdirSync('data', {recursive:true});
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(`NeetCode ${out.neetcode?.solved} (${out.neetcode?.unmatched?.length} unmatched) · LeetCode ${out.leetcode?.solved} · core ${out.core.solved}/${out.core.total} · sources`, out.sources);
