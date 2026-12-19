const { AGENT_WF_AGENT: agent, AGENT_WF_PORT: port } = process.env;

if ((agent === 'claude' || agent === 'codex') && port) {
  let event = process.argv[2];
  let detail;
  if (agent === 'codex') {
    try {
      const payload = JSON.parse(event);
      event = payload?.type === 'agent-turn-complete' ? 'stop' : undefined;
      if (event === 'stop') {
        const { 'thread-id': threadId, 'turn-id': turnId, 'input-messages': inputs } = payload;
        const lastInput = Array.isArray(inputs) ? inputs.at(-1) : undefined;
        const fields = [];
        if (typeof threadId === 'string') fields.push(`thread-id=${threadId}`);
        if (typeof turnId === 'string') fields.push(`turn-id=${turnId}`);
        if (typeof lastInput === 'string') {
          fields.push(`input=${[...lastInput].slice(0, 60).join('')}`);
        }
        if (fields.length) detail = fields.join(' ').slice(0, 300);
      }
    } catch {
      event = undefined;
    }
  }

  if (event === 'stop' || event === 'notification' || event === 'prompt') {
    try {
      await fetch(`http://127.0.0.1:${port}/hook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agent, event, detail }),
        signal: AbortSignal.timeout(2000),
      });
    } catch {
      // An unavailable server should leave the CLI running normally.
    }
  }
}
