import { readFileSync } from 'node:fs';
import { git } from './git-files.mjs';

const prefixes = '功能|feat|修正|fix|重構|refactor|效能|perf|介面|ui|文件|docs|測試|test|維護|chore|發行|release|還原|revert|更新|update';
const pattern = new RegExp('^(' + prefixes + ')[:：][ \\t]*(\\S.*)$', 'u');

function check(title) {
  const subject = title.trimEnd();
  if (/^Merge (?:branch|remote-tracking branch|tag) '[^']+'(?: into \S+)?$|^Merge pull request #\d+ from \S+\/\S+$|^Revert ".+"$/.test(subject)) return;
  const summary = subject.replace(/^(?:fixup|squash|amend)! /, '').match(pattern)?.[2];
  if (!summary || /[。.]$/.test(summary) || [...summary].length > 50) {
    console.error('提交摘要須用白名單前綴與全形或半形冒號，摘要限 1 到 50 字，結尾不可加句號。');
    console.error('可用前綴', prefixes.split('|').join('、'));
    process.exitCode = 1;
  }
}

const [, , mode, range] = process.argv;
if (mode === '--range') {
  for (const title of git('log', '--format=%s', range).toString().split('\n').filter(Boolean)) check(title);
} else if (mode === '--pr') {
  check(process.env.PR_TITLE ?? '');
} else {
  check(readFileSync(mode, 'utf8').split(/\r?\n/).find(line => line.trim() && !line.startsWith('#')) ?? '');
}
