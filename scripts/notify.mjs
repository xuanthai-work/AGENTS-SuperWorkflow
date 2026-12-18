const { AGENT_WF_AGENT: agent, AGENT_WF_PORT: port } = process.env;

if ((agent === 'claude' || agent === 'codex') && port) {
  let event = process.argv[2];
  if (agent === 'codex') {
    try {
      event = JSON.parse(event).type === 'agent-turn-complete' ? 'stop' : undefined;
    } catch {
      event = undefined;
    }
  }

  if (event === 'stop' || event === 'notification' || event === 'prompt') {
    try {
      await fetch(`http://127.0.0.1:${port}/hook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agent, event }),
        signal: AbortSignal.timeout(2000),
      });
    } catch {
      // An unavailable server should leave the CLI running normally.
    }
  }
}
