import json
import os
from pathlib import Path
import queue
import subprocess
import tempfile
import threading

with tempfile.TemporaryDirectory(prefix="omni-opencode-") as temp:
    root = Path(temp)
    project = root / "project"
    project.mkdir()
    env = {key: os.environ[key] for key in ("PATH", "LANG", "TMPDIR") if key in os.environ}
    for key, name in (("XDG_CONFIG_HOME", "config"), ("XDG_DATA_HOME", "data"), ("XDG_STATE_HOME", "state"), ("XDG_CACHE_HOME", "cache")):
        env[key] = str(root / name)
    env.update(OPENCODE_DISABLE_AUTOUPDATE="true", OPENCODE_CONFIG_CONTENT='{"permission":{"edit":"ask","bash":"ask","webfetch":"allow"}}')
    child = subprocess.Popen(
        ["opencode", "acp", "--pure", "--cwd", str(project)],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env, cwd=project,
    )
    responses = queue.Queue()
    errors = []
    def read_stdout():
        for line in child.stdout:
            try: responses.put(json.loads(line))
            except json.JSONDecodeError: pass
        responses.put(None)
    def read_stderr():
        for line in child.stderr:
            errors.append(line.strip())
    threading.Thread(target=read_stdout, daemon=True).start()
    threading.Thread(target=read_stderr, daemon=True).start()
    def request(number, method, params):
        child.stdin.write(json.dumps({"jsonrpc":"2.0","id":number,"method":method,"params":params})+"\n")
        child.stdin.flush()
        while True:
            result = responses.get(timeout=20)
            if result is None:
                raise RuntimeError("Process exited: " + " ".join(errors[-3:])[:500])
            if result.get("id") == number:
                if "error" in result:
                    raise RuntimeError(str(result["error"])[:500])
                return result["result"]
    try:
        init = request(1, "initialize", {"protocolVersion":1,"clientCapabilities":{"fs":{"readTextFile":True,"writeTextFile":True},"terminal":False},"clientInfo":{"name":"omni-audit","version":"1"}})
        print("initialize:",json.dumps({"protocolVersion":init.get("protocolVersion"),"agentCapabilities":init.get("agentCapabilities"),"agentInfo":init.get("agentInfo")}), flush=True)
        session = request(2, "session/new", {"cwd":str(project),"mcpServers":[]})
        print("session/new:",json.dumps({"sessionCreated":bool(session.get("sessionId")),"modes": [(m.get("id"),m.get("name")) for m in (session.get("modes") or {}).get("availableModes",[])],"configOptions":[(m.get("id"),m.get("category")) for m in session.get("configOptions",[])]}),flush=True)
    finally:
        child.terminate()
        try: child.wait(timeout=5)
        except subprocess.TimeoutExpired: child.kill(); child.wait()
