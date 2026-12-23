const { app } = require('electron')
const { join } = require('node:path')
const { mkdirSync, writeFileSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const root = process.env.OMNI_GUI_FIXTURE
const source = process.env.OMNI_GALAXY_SOURCE
const project = join(root, 'project')
const data = join(root, 'profile')
mkdirSync(data, { recursive: true })
mkdirSync(project, { recursive: true })
writeFileSync(join(data, 'settings.json'), JSON.stringify({
  appContext: false, acpAgents: [],
  accounts: { claude: { enabled:false,binaryPath:'/nonexistent/audit-claude' }, codex: { enabled:false,binaryPath:'/nonexistent/audit-codex' } }
}))
execFileSync('git', ['init', '-q', project])
writeFileSync(join(project, 'fixture.txt'), 'before\n')
execFileSync('git', ['-C', project, 'add', 'fixture.txt'])
app.setPath('userData', data)
app.setAppPath(source)
const timeout = setTimeout(() => { console.error('GUI probe timed out'); app.exit(1) }, 25000)
app.once('browser-window-created', (_, window) => {
  window.webContents.once('did-finish-load', async () => {
    try {
      const result = await window.webContents.executeJavaScript(`(async () => {
        const g = window.galaxy;
        const boot = await g.bootstrap();
        const p = await g.projects.create({path:${JSON.stringify(project)},name:'Audit fixture'});
        const initial = await g.files.read(${JSON.stringify(join(project,'fixture.txt'))});
        await g.files.write(${JSON.stringify(join(project,'fixture.txt'))},'after\\n');
        const entries = await g.files.listProject(p.id,'');
        const review = await g.review.read(p.path);
        const git = await g.projects.git(p.id);
        let terminal = null;
        if (${JSON.stringify(process.env.OMNI_GUI_TERMINAL === '1')}) {
          const id = await g.terminal.create(p.path);
          try {
            await g.terminal.resize(id, 90, 24);
            await g.terminal.write(id, "printf '%s' 'terminal-ok' > terminal-fixture.txt\\r");
            terminal = false;
            for (let i = 0; i < 50; i++) {
              await new Promise(resolve => setTimeout(resolve, 100));
              try {
                if ((await g.files.read(${JSON.stringify(join(project,'terminal-fixture.txt'))})).content === 'terminal-ok') { terminal = true; break; }
              } catch {}
            }
          } finally { await g.terminal.close(id); }
        }
        await new Promise(resolve => setTimeout(resolve, 800));
        return { platform:boot.platform, models:boot.models.length, loaded:document.body.innerText.trim().length>0, registeredProject:p.id.length>0, read:initial.content==='before\\n', listed:entries.some(e=>e.name==='fixture.txt'), git:git.isRepo, diff:review.diffs.some(d=>d.path.endsWith('fixture.txt')), terminal };
      })()`)
      console.log('GUI_PROBE', JSON.stringify(result))
      if (!result.loaded || !result.registeredProject || !result.read || !result.listed || !result.git || !result.diff) throw new Error('GUI probe failed')
      if (process.env.OMNI_GUI_TERMINAL === '1' && !result.terminal) throw new Error('Terminal probe failed')
      clearTimeout(timeout)
      app.quit()
    } catch (error) { console.error(error.message); clearTimeout(timeout); app.exit(1) }
  })
})
require(join(source,'out/main/index.js'))
