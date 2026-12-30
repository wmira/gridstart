/** The page that tells how much of the code the tests run, from coverage.json, which scripts/coverage.mjs writes. */
const REPO = 'https://github.com/wmira/gridstart';
const share = (a, b) => ((a / b) * 100).toFixed(1);

/** Lines one after the other as one stretch. */
function stretches(lines) {
  const out = [];
  for (const l of lines) if (out.length > 0 && l === out.at(-1)[1] + 1) out.at(-1)[1] = l; else out.push([l, l]);
  return out;
}

export function coveragePage({ commit, date, total, files }, icon) {
  const link = (file, [a, b]) => `<a href="${REPO}/blob/${commit}/${file}#L${a}${b > a ? `-L${b}` : ''}">${a}${b > a ? `–${b}` : ''}</a>`;
  const cell = (a, b) => `<td class="share"><span style="--share:${share(a, b)}%">${share(a, b)}%</span></td>`;
  const row = (f) => {
    const gaps = stretches(f.missed);
    return `<tr><th scope="row"><a href="${REPO}/blob/${commit}/${f.file}">${f.file.slice(4)}</a></th><td class="count">${f.lines.toLocaleString('en')}</td>${cell(f.linesRun, f.lines)}${cell(f.codeRun, f.code)}<td>${
      gaps.length === 0 ? '' : `<details><summary>${f.missed.length} ${f.missed.length === 1 ? 'line' : 'lines'}</summary><p>${gaps.map((g) => link(f.file, g)).join(', ')}</p></details>`}</td></tr>`;
  };
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>gridstart: test coverage</title>
<meta name="description" content="How much of gridstart's code its tests run, file by file.">
${icon}
<link rel="stylesheet" href="demo.css">
<link rel="stylesheet" href="coverage.css">
<header>
  <div class="top">
    <div class="names"><h1><a href="gridstart.html">gridstart</a></h1> <a href="gridnext.html">gridnext</a></div>
    <p>Test coverage</p>
    <nav><a href="./">Overview</a> <a href="${REPO}">Source on GitHub</a></nav>
  </div>
</header>
<main>
  <p class="sum">The tests run <b>${share(total.linesRun, total.lines)}%</b> of the ${total.lines.toLocaleString('en')} lines of code, and <b>${share(total.codeRun, total.code)}%</b> of everything on them.</p>
  <p class="how">The second number is the stricter one: it also counts the half of a condition that never came up. Most tests put the same random steps to gridstart and to AG Grid in Chrome and compare what comes out. That a line ran does not say that its result was looked at. The engine is compared with a plain version that works everything out from scratch. Measured by Chrome and Node at <a href="${REPO}/commit/${commit}">${commit}</a>, ${date}.</p>
  <div class="wide"><table>
    <thead><tr><th scope="col">File in src</th><th scope="col" class="count">Lines</th><th scope="col">Lines run</th><th scope="col">Code run</th><th scope="col">Never run</th></tr></thead>
    <tbody>
${files.map(row).join('\n')}
    </tbody>
  </table></div>
</main>
</html>
`;
}
