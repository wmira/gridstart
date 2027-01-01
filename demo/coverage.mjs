/** The page that tells how much of the code the tests run, from coverage.json, which scripts/coverage.mjs writes. */
const REPO = 'https://github.com/wmira/gridstart';
const share = (a, b) => ((a / b) * 100).toFixed(1);

/** Lines one after the other as one stretch. */
function stretches(lines) {
  const out = [];
  for (const l of lines) if (out.length > 0 && l === out.at(-1)[1] + 1) out.at(-1)[1] = l; else out.push([l, l]);
  return out;
}

const HOW = {
  gridstart: 'Most of its tests put the same random steps to gridstart and to AG Grid in Chrome and compare what comes out. The engine is compared with a plain version that works everything out from scratch.',
  gridnext: 'Its tests make random changes and compare the result with a simple way to do the same, and go through its features in Chrome with real keys and clicks, with the cells as elements and on a canvas. What runs in its worker is counted too. The engine it shares with gridstart is counted there.',
};

function section(grid, { commit, date, total, files }) {
  const link = (file, [a, b]) => `<a href="${REPO}/blob/${commit}/${file}#L${a}${b > a ? `-L${b}` : ''}">${a}${b > a ? `–${b}` : ''}</a>`;
  const cell = (a, b) => `<td class="share"><span style="--share:${share(a, b)}%">${share(a, b)}%</span></td>`;
  const row = (f) => {
    const gaps = stretches(f.missed);
    return `<tr><th scope="row"><a href="${REPO}/blob/${commit}/${f.file}">${f.file.split('/').pop()}</a></th><td class="count">${f.lines.toLocaleString('en')}</td>${cell(f.linesRun, f.lines)}${cell(f.codeRun, f.code)}<td>${
      gaps.length === 0 ? '' : `<details><summary>${f.missed.length} ${f.missed.length === 1 ? 'line' : 'lines'}</summary><p>${gaps.map((g) => link(f.file, g)).join(', ')}</p></details>`}</td></tr>`;
  };
  return `<section id="${grid}">
  <h2>${grid}</h2>
  <p class="sum">Its tests run <b>${share(total.linesRun, total.lines)}%</b> of the ${total.lines.toLocaleString('en')} lines of code, and <b>${share(total.codeRun, total.code)}%</b> of everything on them.</p>
  <p class="how">${HOW[grid]} Measured by Chrome and Node at <a href="${REPO}/commit/${commit}">${commit}</a>, ${date}.</p>
  <div class="wide"><table>
    <thead><tr><th scope="col">File in ${files[0].file.slice(0, files[0].file.lastIndexOf('/'))}</th><th scope="col" class="count">Lines</th><th scope="col">Lines run</th><th scope="col">Code run</th><th scope="col">Never run</th></tr></thead>
    <tbody>
${files.map(row).join('\n')}
    </tbody>
  </table></div>
</section>`;
}

/** `grids` is what is in coverage.json, by the name of the grid. */
export function coveragePage(grids, icon) {
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Test coverage of gridstart and gridnext</title>
<meta name="description" content="How much of the code of gridstart and gridnext their tests run, file by file.">
${icon}
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400..700&amp;display=swap">
<link rel="stylesheet" href="demo.css">
<link rel="stylesheet" href="coverage.css">
<header>
  <div class="top">
    <div class="names"><h1>Test coverage</h1> <a href="#gridstart">gridstart</a> <a href="#gridnext">gridnext</a></div>
    <p>How much of each grid’s code its own tests run, file by file.</p>
    <nav><a href="./">Overview</a> <a href="${REPO}">Source on GitHub</a></nav>
  </div>
</header>
<main>
  <p class="how">There are two numbers for each. The second is the stricter one, as it also counts the half of a condition that never came up. That a line ran does not say that its result was looked at.</p>
${Object.entries(grids).map(([grid, counted]) => section(grid, counted)).join('\n')}
</main>
</html>
`;
}
