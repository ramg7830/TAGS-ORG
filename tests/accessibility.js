// Development-only page. Import the same React entry point and CSS as the live site.
import '../src/main.jsx'
import axe from 'axe-core'

const report = document.querySelector('#report')
const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
const lines = []

async function scan(name) {
  await frame()
  const { violations, incomplete } = await axe.run({ exclude: [['#report']] }, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
  })
  lines.push(name + ' — ' + violations.length + ' violations. Manual review: ' +
    (incomplete.map(issue => issue.id).join(', ') || 'none flagged'))
  for (const issue of incomplete) {
    lines.push('  ' + issue.id + ' on ' + issue.nodes.map(node => node.target.join(' ')).join(', '))
  }
  for (const issue of violations) {
    lines.push(issue.id + ' ' + issue.help + ' (' + issue.nodes.length + ')')
    for (const node of issue.nodes.slice(0, 4)) lines.push('  ' + node.target + ': ' + node.failureSummary)
  }
}

async function activate(selector) {
  const control = document.querySelector(selector)
  if (!control) throw new Error('Missing control ' + selector)
  control.click()
  await frame()
}

async function run() {
  await frame()
  await document.fonts.ready
  await scan('Home')
  if (document.querySelector('.menu-toggle').offsetWidth) {
    await activate('.menu-toggle')
    await scan('Open navigation')
    await activate('.menu-toggle')
  }
  await activate('.stage-actions [aria-haspopup="dialog"]')
  await scan('Photo viewer')
  await activate('dialog .close')
  await activate('.footer-base button')
  await scan('Photo credits')
  await activate('dialog .close')
  report.textContent = 'axe-core ' + axe.version + ' at ' + innerWidth + 'px\n' + lines.join('\n')
  document.title = 'TAGS checks complete'
}

run().catch(error => {
  report.textContent = 'Audit failed. ' + error.message
  document.title = 'TAGS checks failed'
})
