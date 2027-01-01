const { app } = require('electron')
const { join } = require('node:path')
const { mkdirSync, realpathSync, writeFileSync } = require('node:fs')
const childProcess = require('node:child_process')
const { execFileSync } = childProcess
const coreProbe = process.env.OMNI_GUI_CORE === '1'
const coreCrash = process.env.OMNI_GUI_CORE_CRASH === '1'
let coreChild = null
let coreClose = null
if (coreProbe) {
  const spawn = childProcess.spawn
  childProcess.spawn = function (command, args, options) {
    const child = spawn.call(this, command, args, options)
    if (Array.isArray(args) && args.includes('-m') && args.includes('omniharness')) {
      if (coreChild) throw new Error('Duplicate Python Core process')
      coreChild = child
      child.once('close', (code, signal) => { coreClose = { code, signal } })
    }
    return child
  }
  app.once('will-quit', (event) => {
    const confirmed = !!coreClose && (coreCrash ? coreClose.signal === 'SIGKILL' : coreClose.code === 0 && coreClose.signal === null)
    console.log('CORE_EXIT_PROBE', JSON.stringify({ confirmed, close: coreClose }))
    if (!confirmed) { event.preventDefault(); app.exit(1) }
  })
}
const root = process.env.OMNI_GUI_FIXTURE
const source = process.env.OMNI_GALAXY_SOURCE
const proposalRestart = process.env.OMNI_GUI_PROPOSAL_RESTART === '1'
const project = join(root, 'project')
const data = join(root, 'profile')
if (!proposalRestart) {
  mkdirSync(data, { recursive: true })
  mkdirSync(project, { recursive: true })
  writeFileSync(join(data, 'settings.json'), JSON.stringify({
  appContext: false, acpAgents: [],
  accounts: { claude: { enabled:false,binaryPath:'/nonexistent/audit-claude' }, codex: { enabled:false,binaryPath:'/nonexistent/audit-codex' } }
  }))
  execFileSync('git', ['init', '-q', project])
  writeFileSync(join(project, 'fixture.txt'), 'before\n')
  execFileSync('git', ['-C', project, 'add', 'fixture.txt'])
}
const proposalProbe = process.env.OMNI_GUI_PROPOSAL === '1'
const proposalChat = 'c_proposal_gui_fixture'
let proposalPath = ''
if (proposalProbe || proposalRestart) {
  // Isolate the existing artifactsDir/homedir convention without touching the real home.
  const probeHome = join(realpathSync(root), 'home')
  require('node:os').homedir = () => probeHome
  const proposalProject = join(root, 'proposal-project')
  proposalPath = join(probeHome, '.galaxy', proposalChat, 'artifacts', 'plan.md')
  if (!proposalRestart) {
  mkdirSync(proposalProject, { recursive: true })
  mkdirSync(join(proposalPath, '..'), { recursive: true })
  writeFileSync(proposalPath, '---\nname: GUI proposal\n---\nGUI frozen plan v1\n')
  const now = Date.now()
  writeFileSync(join(data, 'projects.json'), JSON.stringify([{ id:'proposal-project', name:'Proposal fixture', path:proposalProject, createdAt:now, isGit:false }]))
  writeFileSync(join(data, 'chats.json'), JSON.stringify([{
    id:proposalChat, projectId:'proposal-project', title:'B3 proposal fixture', createdAt:now, updatedAt:now,
    status:'idle', unread:false, modelKey:'Default:galaxycode/galaxy-1', initialSubscription:'Default', effort:null,
    ultra:false, fast:false, ultrafast:false, permissionMode:'ask', workspace:'local', worktree:null,
    usage:{inputTokens:0,outputTokens:0,cost:0,contextTokens:0}, queued:[]
  }]))
  mkdirSync(join(data,'chats'), { recursive:true })
  writeFileSync(join(data,'chats',proposalChat+'.json'), JSON.stringify({ engine:{}, items:[{
    kind:'user', id:'fixture-user', ts:now, text:'Review a proposal', attachments:[], mode:'plan'
  },{
    kind:'tool', id:'fixture-plan', ts:now, endedAt:now, status:'done', tool:'create', name:'Edit',
    title:'Create plan', input:{}, meta:{diffs:[{path:proposalPath,added:4,removed:0,created:true,patch:'@@ -0,0 +1,4 @@\n+GUI frozen plan v1\n'}]}
  }]}))
  }
}
app.setPath('userData', data)
app.setAppPath(source)
const timeout = setTimeout(() => { console.error('GUI probe timed out'); app.exit(1) }, 40000)
app.once('browser-window-created', (_, window) => {
  window.webContents.once('did-finish-load', async () => {
    try {
      if (proposalRestart) {
        const result = await window.webContents.executeJavaScript(`(async()=>{
          const g=window.galaxy;
          const review=await g.proposals.review(${JSON.stringify(proposalChat)},${JSON.stringify(proposalPath)});
          const versions=review.document.versions;
          return {versions:versions.length, first:versions[0].content.includes('GUI frozen plan v1'),
            second:versions[1].content.includes('GUI corrected plan v2'), parent:versions[1].parentVersion===1,
            superseded:review.document.approvals.some(a=>a.version===1&&a.status==='superseded'),
            rejected:review.document.proposal.status==='rejected', blocked:!review.canBuild};
        })()`)
        console.log('PROPOSAL_RESTART_PROBE', JSON.stringify(result))
        if (result.versions !== 2 || Object.entries(result).some(([key,value]) => key !== 'versions' && value !== true)) throw new Error('Proposal restart probe failed')
        clearTimeout(timeout)
        app.quit()
        return
      }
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
        let proposal = null;
        if (${JSON.stringify(proposalProbe)}) {
          const chatId = ${JSON.stringify(proposalChat)}, path = ${JSON.stringify(proposalPath)};
          const wait = async (check, label) => {
            for (let i=0;i<60;i++) {
              const value=check(); if(value) return value;
              await new Promise(resolve=>setTimeout(resolve,100));
            }
            throw new Error('Proposal UI timeout: '+label);
          };
          const button = (label) => [...document.querySelectorAll('button')].find(el=>el.textContent.trim()===label);
          (await wait(()=>button('B3 proposal fixture'),'chat sidebar')).click();
          (await wait(()=>button('Review v1'),'review v1')).click();
          (await wait(()=>button('Approve v1'),'approve v1')).click();
          await wait(()=>{const b=button('Build v1');return b&&!b.disabled},'approved Build');
          const first=await g.proposals.review(chatId,path);
          const a=first.latestApproval;
          await g.files.write(path,'---\\nname: GUI proposal\\n---\\nGUI corrected plan v2\\n');
          let staleRefused=false;
          try { await g.chats.send({chatId,text:'',attachments:[],plan:path,proposal:{proposalId:a.proposalId,version:a.version,contentHash:a.contentHash,approvalId:a.approvalId}}); }
          catch { staleRefused=true; }
          (await wait(()=>button('Refresh'),'refresh')).click();
          await wait(()=>button('Approve v2'),'new version');
          (await wait(()=>button('Compare v1 → v2'),'compare')).click();
          const diff=await wait(()=>[...document.querySelectorAll('pre')].find(el=>el.innerText.includes('GUI corrected plan v2')&&el.innerText.includes('GUI frozen plan v1')),'diff view');
          const select=await wait(()=>document.querySelector('select[aria-label="Proposal version"]'),'history selector');
          select.value='1';select.dispatchEvent(new Event('change',{bubbles:true}));
          const historical=await wait(()=>[...document.querySelectorAll('pre')].find(el=>el.innerText.includes('GUI frozen plan v1')&&!el.innerText.includes('GUI corrected plan v2')),'historical content');
          select.value='2';select.dispatchEvent(new Event('change',{bubbles:true}));
          (await wait(()=>button('Reject v2'),'reject v2')).click();
          await wait(()=>!button('Approve v2')&&button('Build v2')?.disabled,'rejected Build');
          const second=await g.proposals.review(chatId,path);
          proposal={ approved:first.canBuild, staleRefused, diff:!!diff, history:!!historical,
            versions:second.document.versions.length, rejected:second.document.proposal.status==='rejected', buildDisabled:!second.canBuild };
          if(Object.entries(proposal).some(([k,v])=>k!=='versions'&&v!==true)||proposal.versions!==2) throw new Error('Proposal UI probe failed');
        }
        await new Promise(resolve => setTimeout(resolve, 800));
        return { platform:boot.platform, models:boot.models.length, loaded:document.body.innerText.trim().length>0, registeredProject:p.id.length>0, read:initial.content==='before\\n', listed:entries.some(e=>e.name==='fixture.txt'), git:git.isRepo, diff:review.diffs.some(d=>d.path.endsWith('fixture.txt')), terminal, proposal };
      })()`)
      if (coreProbe) {
        const core = await window.webContents.executeJavaScript(`(async () => {
          const api = window.galaxy.pythonCore;
          let status;
          for (let i = 0; i < 100; i++) {
            status = await api.status();
            if (status.state === 'ready' || status.state === 'failed') break;
            await new Promise(resolve => setTimeout(resolve, 100));
          }
          const pings = await Promise.all(Array.from({length: 20}, () => api.ping()));
          return {status, concurrent: pings.every(p => p.ok === true), readOnly: Object.keys(api).sort().join(',') === 'ping,status'};
        })()`)
        if (core.status.state !== 'ready' || core.status.info.protocolVersion !== 1 || !core.concurrent || !core.readOnly || !coreChild?.pid) throw new Error('Core IPC probe failed')
        console.log('CORE_IPC_PROBE', JSON.stringify(core))
        if (coreCrash) {
          coreChild.kill('SIGKILL')
          const outcome = await window.webContents.executeJavaScript(`(async () => {
            const api = window.galaxy.pythonCore;
            for (let i = 0; i < 60; i++) {
              const status = await api.status();
              if (status.state === 'failed' && document.body.innerText.includes('Python Core unavailable')) {
                let denied = false;
                try { await api.ping(); } catch { denied = true; }
                return {failed: true, denied, visible: true};
              }
              await new Promise(resolve => setTimeout(resolve, 100));
            }
            return {failed: false};
          })()`)
          console.log('CORE_CRASH_PROBE', JSON.stringify(outcome))
          if (!outcome.failed || !outcome.denied || !outcome.visible) throw new Error('Core crash probe failed')
        }
      }
      console.log('GUI_PROBE', JSON.stringify(result))
      if (!result.loaded || !result.registeredProject || !result.read || !result.listed || !result.git || !result.diff) throw new Error('GUI probe failed')
      if (process.env.OMNI_GUI_TERMINAL === '1' && !result.terminal) throw new Error('Terminal probe failed')
      clearTimeout(timeout)
      app.quit()
    } catch (error) { console.error(error.message); clearTimeout(timeout); app.exit(1) }
  })
})
require(join(source,'out/main/index.js'))
