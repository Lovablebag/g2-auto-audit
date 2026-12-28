// Builds the workbook off the main thread with Python in the browser (Pyodide). The loaded files never leave this computer.
const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.28.3/full/';
const SOURCES = ['engine.py','lib.py','prep.py','build.py','allot.py','offers.py','plans.py','charts.py','demand.py','summary.py','finish.py'];
const WHEELS = ['vendor/et_xmlfile-2.0.0-py3-none-any.whl','vendor/openpyxl-3.1.5-py2.py3-none-any.whl'];

const say = m => self.postMessage({type:'progress', text:m});

async function get(path){
  const r = await fetch(path, {credentials:'same-origin', cache:'no-cache'});
  if(!r.ok || r.redirected) throw new Error('Could not load '+path+' (are you still signed in?)');
  return r.arrayBuffer();
}

self.onmessage = async e => {
  const {files, opts} = e.data;
  try{
    say('Starting Python…');
    importScripts(PYODIDE+'pyodide.js');
    const py = await loadPyodide({indexURL: PYODIDE});
    say('Loading libraries…');
    await py.loadPackage(['pandas']);
    for(const w of WHEELS) py.unpackArchive(await get(w), 'wheel');
    py.FS.mkdir('/wb');
    for(const n of SOURCES) py.FS.writeFile('/wb/'+n, new Uint8Array(await get(n)));
    py.FS.mkdir('/in');
    const names = [];
    files.forEach((f,i)=>{ py.FS.writeFile('/in/'+i, new Uint8Array(f.data)); f.data = null; names.push(f.name); });
    py.globals.set('NAMES_JSON', JSON.stringify(names));
    py.globals.set('OPTS_JSON', JSON.stringify(opts));
    py.globals.set('say_js', say);
    const out = py.runPython(`
import sys, json, os
sys.path.insert(0, '/wb')
import engine
files = []
for i, name in enumerate(json.loads(NAMES_JSON)):
    with open(f'/in/{i}', 'rb') as fh:
        files.append((name, fh.read()))
    os.remove(f'/in/{i}')
engine.generate(files, json.loads(OPTS_JSON), progress=lambda m: say_js(m + '…'))
`);
    const bytes = out.toJs();
    out.destroy();
    self.postMessage({type:'done', bytes}, [bytes.buffer]);
  }catch(err){
    const lines = String(err && err.message || err).trim().split('\n');
    self.postMessage({type:'error', text: lines[lines.length-1].replace(/^ValueError: /,'')});
  }
};
