const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const zlib = require('zlib');

process.chdir(path.resolve(__dirname, '..'));

const examplePath = 'n8n/transkep-ai-assistant.example.json';
const livePath = 'n8n/transkep-ai-assistant.json';

assert(fs.existsSync(examplePath), `Missing ${examplePath}`);
const exampleRaw = fs.readFileSync(examplePath, 'utf8');
const exampleWf = JSON.parse(exampleRaw);

const hasLive = fs.existsSync(livePath);
const liveRaw = hasLive ? fs.readFileSync(livePath, 'utf8') : null;
const liveWf = hasLive ? JSON.parse(liveRaw) : null;

// Helper to build shared VM sandbox for n8n Code nodes
function buildCodeSandbox(opts = {}) {
  const inputJson = opts.inputJson !== undefined ? opts.inputJson : {};
  const inputBinary = opts.inputBinary;
  const inputAll = opts.inputAll;
  const nodeMap = opts.nodeMap || {};
  const nodeBinaryMap = opts.nodeBinaryMap || {};
  const nodeAllMap = opts.nodeAllMap || {};
  const staticData = opts.staticData || {};

  const defaultAll = Array.isArray(inputAll)
    ? inputAll
    : [inputBinary !== undefined ? { json: inputJson, binary: inputBinary } : { json: inputJson }];

  const getBinaryDataBuffer = opts.getBinaryDataBuffer || (async (itemIndex, propName) => {
    const entry = defaultAll[itemIndex];
    const bin = entry && entry.binary && entry.binary[propName];
    if (!bin) throw new Error(`Missing binary[${propName}] at index ${itemIndex}`);
    if (bin._buffer) return bin._buffer;
    if (typeof bin.data === 'string') return Buffer.from(bin.data, 'base64');
    return Buffer.alloc(0);
  });

  return {
    $input: {
      first: () => defaultAll[0] || { json: {} },
      all: () => defaultAll,
    },
    $: (refName) => {
      if (opts.strictNodes && !(refName in nodeMap) && !(refName in nodeAllMap) && !(refName in nodeBinaryMap)) {
        throw new Error(`Node '${refName}' has not been executed`);
      }
      if (Array.isArray(nodeAllMap[refName])) {
        const list = nodeAllMap[refName];
        return {
          first: () => list[0] || { json: {} },
          item: list[0] || { json: {} },
          all: () => list,
        };
      }
      const val = nodeMap[refName] || {};
      const binVal = nodeBinaryMap[refName];
      const itemObj = binVal !== undefined ? { json: val, binary: binVal } : { json: val };
      return {
        first: () => itemObj,
        item: itemObj,
        all: () => [itemObj],
      };
    },
    $getWorkflowStaticData: (scope) => {
      if (scope === 'global') return staticData;
      return {};
    },
    helpers: {
      getBinaryDataBuffer,
      ...(opts.httpRequest ? { httpRequest: opts.httpRequest } : {}),
      ...(opts.prepareBinaryData ? { prepareBinaryData: opts.prepareBinaryData } : {}),
    },
    Buffer,
    Uint8Array,
    DataView,
    TextDecoder,
    TextEncoder,
    Blob,
    ReadableStream,
    DecompressionStream,
    Response,
    Promise,
    setTimeout: opts.setTimeout || setTimeout,
    encodeURIComponent,
    decodeURIComponent,
    Intl,
    Date,
    String,
    Number,
    Boolean,
    Array,
    Object,
    JSON,
    Math,
    RegExp,
    Error,
    parseInt,
    parseFloat,
  };
}

// Helper to run any sync n8n Code node inside an isolated vm context
function runCodeNode(wf, nodeName, opts = {}) {
  const node = wf.nodes.find((n) => n.name === nodeName);
  assert(node && node.parameters && typeof node.parameters.jsCode === 'string', `Missing Code node: ${nodeName}`);
  const sandbox = buildCodeSandbox(opts);
  const wrappedCode = `(function() {\n${node.parameters.jsCode}\n}).call({ helpers: helpers })`;
  const script = new vm.Script(wrappedCode, { filename: `${nodeName}.vm.js` });
  return script.runInNewContext(sandbox);
}

// Helper to run any async n8n Code node (using top-level await + this.helpers)
async function runCodeNodeAsync(wf, nodeName, opts = {}) {
  const node = wf.nodes.find((n) => n.name === nodeName);
  assert(node && node.parameters && typeof node.parameters.jsCode === 'string', `Missing Code node: ${nodeName}`);
  const sandbox = buildCodeSandbox(opts);
  const wrappedCode = `(async function() {\n${node.parameters.jsCode}\n}).call({ helpers: helpers })`;
  const script = new vm.Script(wrappedCode, { filename: `${nodeName}.async.vm.js` });
  return await script.runInNewContext(sandbox);
}

// 1. Validate Workflow Topology, Expressions, Naming & Model Configuration
function validateWorkflowTopology(wf, rawText, label) {
  assert.strictEqual(wf.name, 'Transkep AI Assistant', `${label}: workflow name must be 'Transkep AI Assistant'`);
  assert(!/zet+bot+/i.test(rawText), `${label}: must not contain ZettBOT/zetbott branding anywhere`);
  assert(!rawText.includes('.item.json'), `${label}: avoid fragile .item.json references after async/branch nodes; use .first().json or direct $json`);

  const byName = new Map();
  const byId = new Map();
  for (const n of wf.nodes) {
    assert(n.id && !byId.has(n.id), `${label}: duplicate/missing node id on ${n.name}`);
    assert(n.name && !byName.has(n.name), `${label}: duplicate/missing node name ${n.name}`);
    byId.set(n.id, n);
    byName.set(n.name, n);
  }

  for (const [srcName, connGroups] of Object.entries(wf.connections || {})) {
    assert(byName.has(srcName), `${label}: connection source '${srcName}' missing from nodes`);
    for (const [connType, outputs] of Object.entries(connGroups)) {
      assert(Array.isArray(outputs), `${label}: connection '${srcName}.${connType}' must be array`);
      for (const branch of outputs) {
        for (const edge of branch) {
          assert(byName.has(edge.node), `${label}: connection target '${edge.node}' from '${srcName}' missing from nodes`);
        }
      }
    }
  }

  const routerNode = byName.get('Router Perintah (AI vs Docker vs Menu)');
  assert(routerNode && routerNode.type === 'n8n-nodes-base.switch', `${label}: missing Router Switch node`);
  assert.strictEqual(routerNode.parameters.fallbackOutput, 0, `${label}: Switch fallbackOutput must be 0 (ai_chat)`);
  const routerConns = wf.connections['Router Perintah (AI vs Docker vs Menu)'].main;
  assert.strictEqual(routerConns.length, 3, `${label}: Router must have 3 branches (ai_chat, docker, quick_reply)`);

  const ifDockerAi = byName.get('Analisa Docker dengan AI? (IF)');
  assert(ifDockerAi && ifDockerAi.type === 'n8n-nodes-base.if', `${label}: missing Analisa Docker dengan AI? (IF)`);
  const ifDockerConns = wf.connections['Analisa Docker dengan AI? (IF)'].main;
  assert.strictEqual(ifDockerConns.length, 2, `${label}: IF node must have true (AI) and false (direct report) branches`);

  const geminiNode = byName.get('Google Gemini Chat Model');
  assert(geminiNode, `${label}: missing Google Gemini Chat Model node`);
  assert.strictEqual(
    geminiNode.parameters.modelName,
    'models/gemini-3.8-flash',
    `${label}: must use valid models/gemini-3.8-flash (not gemini-4-hydrogen)`
  );

  const stopTypingNode = byName.get('WAHA Stop Typing');
  const stopChatParam = stopTypingNode.parameters.bodyParameters.parameters.find((p) => p.name === 'chatId');
  assert(
    stopChatParam && stopChatParam.value.includes("$('Context & Router Transkep (Code)').first().json.replyChatId"),
    `${label}: WAHA Stop Typing must dynamically bind replyChatId`
  );

  const sshNode = byName.get('SSH Cek Kontainer Docker');
  assert(sshNode && sshNode.continueOnFail === true, `${label}: SSH node must have continueOnFail: true`);
  assert.strictEqual(
    sshNode.parameters.cwd,
    '={{ "" }}',
    `${label}: SSH cwd must evaluate to empty string so node-ssh does not prepend Unix 'cd . ;' onto Windows cmd.exe`
  );
  assert.strictEqual(
    sshNode.parameters.command,
    'docker ps -a --format json',
    `${label}: SSH ps command must avoid quotes/pipes/operators for clean Windows OpenSSH execution`
  );

  const sshOkIf = byName.get('SSH Berhasil? (IF)');
  assert(sshOkIf && sshOkIf.type === 'n8n-nodes-base.if', `${label}: missing SSH Berhasil? (IF)`);
  assert.strictEqual(wf.connections['SSH Berhasil? (IF)'].main.length, 2, `${label}: SSH Berhasil? IF must have true & false branches`);

  const sshStatsNode = byName.get('SSH Cek Resource Docker');
  assert(sshStatsNode && sshStatsNode.continueOnFail === true, `${label}: SSH stats node must have continueOnFail: true`);
  assert.strictEqual(sshStatsNode.parameters.cwd, '={{ "" }}', `${label}: SSH stats cwd must evaluate to empty string`);
  assert.strictEqual(
    sshStatsNode.parameters.command,
    'docker stats --no-stream --format json',
    `${label}: SSH stats command must use zero-quote --format json`
  );

  const agentNode = byName.get('Transkep AI Agent');
  assert(agentNode && agentNode.type === '@n8n/n8n-nodes-langchain.agent', `${label}: missing Transkep AI Agent`);
  assert.strictEqual(agentNode.parameters.text, '={{ $json.cleanPrompt }}', `${label}: Agent text must bind directly to $json.cleanPrompt`);
  assert.strictEqual(
    agentNode.parameters.options.systemMessage,
    '={{ $json.fullSystemPrompt }}',
    `${label}: Agent systemMessage must bind directly to $json.fullSystemPrompt`
  );
  assert(wf.connections['Google Gemini Chat Model'].ai_languageModel[0][0].node === 'Transkep AI Agent');
  assert(wf.connections['Memori Percakapan (20 Chat)'].ai_memory[0][0].node === 'Transkep AI Agent');

  // Multimodal branch topology validation (WAHA GOWS -> Gemini Multimodal / Office / Text -> Agent)
  assert.strictEqual(
    routerConns[0][0].node,
    'Ada Lampiran Media? (IF)',
    `${label}: ai_chat branch must check Ada Lampiran Media? (IF)`
  );
  for (const reqNode of [
    'Ada Lampiran Media? (IF)',
    'URL Media Tersedia? (IF)',
    'WAHA Download Media',
    'Proses & Ekstrak Media (Code)',
    'Perlu Gemini Multimodal? (IF)',
    'Media Siap ke AI Agent? (IF)',
    'Gemini Multimodal Reader (HTTP)',
    'Evaluasi Hasil Multimodal (Code)',
    'Multimodal Perlu Fallback? (IF)',
    'Gemini Multimodal Fallback (HTTP)',
    'Gabung Hasil Media ke Prompt AI (Code)',
    'Ekstraksi Multimodal Berhasil? (IF)',
    'Siapkan Pesan Error Media (Code)',
  ]) {
    assert(byName.has(reqNode), `${label}: missing multimodal node '${reqNode}'`);
  }
  const wahaDl = byName.get('WAHA Download Media');
  assert.strictEqual(wahaDl.continueOnFail, true, `${label}: WAHA Download Media must keep continueOnFail: true`);
  assert.strictEqual(
    wahaDl.parameters.options.response.response.responseFormat,
    'file',
    `${label}: WAHA Download Media must use binary file responseFormat`
  );
  const mmPrimary = byName.get('Gemini Multimodal Reader (HTTP)');
  assert(String(mmPrimary.parameters.url).includes('models/gemini-3.8-flash:generateContent'), `${label}: primary multimodal node must target gemini-3.8-flash`);
  assert.strictEqual(mmPrimary.parameters.authentication, 'predefinedCredentialType');
  assert.strictEqual(mmPrimary.parameters.nodeCredentialType, 'googlePalmApi');
  assert.strictEqual(mmPrimary.continueOnFail, true);

  const mmFallback = byName.get('Gemini Multimodal Fallback (HTTP)');
  assert(String(mmFallback.parameters.url).includes('models/gemini-3.5-flash-lite:generateContent'), `${label}: fallback multimodal node must target gemini-3.5-flash-lite`);
  assert.strictEqual(mmFallback.parameters.authentication, 'predefinedCredentialType');
  assert.strictEqual(mmFallback.parameters.nodeCredentialType, 'googlePalmApi');
  assert.strictEqual(mmFallback.continueOnFail, true);

  // Ensure every Code node compiles cleanly (sync & async helpers)
  for (const n of wf.nodes) {
    if (n.type === 'n8n-nodes-base.code') {
      new vm.Script(`(async function(){\n${n.parameters.jsCode}\n})()`, { filename: `${label}:${n.name}` });
    }
  }
}

validateWorkflowTopology(exampleWf, exampleRaw, 'transkep-ai-assistant.example.json');
if (hasLive) {
  validateWorkflowTopology(liveWf, liveRaw, 'transkep-ai-assistant.json');

  // Verify zero unsanitized placeholders remain in live local JSON
  assert(!/<GANTI_[A-Z0-9_]+>/.test(liveRaw), 'Live transkep-ai-assistant.json must not contain <GANTI_...> placeholders');

  // Verify parity between live & example workflow structure
  assert.strictEqual(liveWf.nodes.length, exampleWf.nodes.length, 'Live & example workflows must have identical node count');
  for (let i = 0; i < liveWf.nodes.length; i++) {
    assert.strictEqual(liveWf.nodes[i].name, exampleWf.nodes[i].name, `Node name mismatch at index ${i}`);
    assert.strictEqual(liveWf.nodes[i].type, exampleWf.nodes[i].type, `Node type mismatch at index ${i}`);
  }
  assert.deepStrictEqual(liveWf.connections, exampleWf.connections, 'Live & example workflow connections must be identical');
}

// Verify required sanitization placeholders exist in .example.json
for (const ph of [
  '<GANTI_WA_ADMIN_CHAT_ID>',
  '<GANTI_NO_WA_ADMIN_TANPA_NOL>',
  '<GANTI_NO_WA_BOT>',
  '<GANTI_WAHA_API_KEY>',
  '<GANTI_GEMINI_CREDENTIAL_ID>',
  '<GANTI_SSH_CREDENTIAL_ID>',
  '<GANTI_N8N_INSTANCE_ID>',
  '<GANTI_WORKFLOW_ID>',
]) {
  assert(exampleRaw.includes(ph), `Example blueprint missing placeholder: ${ph}`);
}
console.log('[PASS] Workflow topology, model version, Transkep branding & blueprint parity checks passed.');

// 2. Behavioral VM Simulations against actual workflow Code nodes
function buildMinimalZipBuffer(fileMap) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;
  for (const [rawName, content] of Object.entries(fileMap)) {
    const nameBuf = Buffer.from(rawName, 'utf8');
    const rawBuf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
    const compBuf = zlib.deflateRawSync(rawBuf);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0, 6);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(0, 14);
    lh.writeUInt32LE(compBuf.length, 18);
    lh.writeUInt32LE(rawBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    localParts.push(lh, nameBuf, compBuf);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0, 8);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(0, 16);
    ch.writeUInt32LE(compBuf.length, 20);
    ch.writeUInt32LE(rawBuf.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt16LE(0, 30);
    ch.writeUInt16LE(0, 32);
    ch.writeUInt32LE(offset, 42);
    cdParts.push(ch, nameBuf);

    offset += lh.length + nameBuf.length + compBuf.length;
  }
  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  const count = Object.keys(fileMap).length;
  eocd.writeUInt16LE(count, 8);
  eocd.writeUInt16LE(count, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, cdBuf, eocd]);
}

async function runBehaviorSuite(wf, opts) {
  const { adminChatId, adminDigitsNoZero, botPhone, label } = opts;

  function makeWebhookEvent(overrides = {}) {
    const payload = {
      id: 'msg-001',
      from: overrides.from !== undefined ? overrides.from : adminChatId,
      senderPn: overrides.from === undefined ? adminDigitsNoZero : overrides.senderPn,
      fromMe: overrides.fromMe !== undefined ? overrides.fromMe : false,
      body: overrides.body !== undefined ? overrides.body : 'Halo Transkep AI!',
      notifyName: overrides.notifyName !== undefined ? overrides.notifyName : 'Admin',
      _data: overrides._data || {},
    };
    if (overrides.hasMedia !== undefined) payload.hasMedia = overrides.hasMedia;
    if (overrides.media !== undefined) payload.media = overrides.media;
    if (overrides.mediaUrl !== undefined) payload.mediaUrl = overrides.mediaUrl;
    if (overrides.mimetype !== undefined) payload.mimetype = overrides.mimetype;
    if (overrides.filename !== undefined) payload.filename = overrides.filename;
    if (overrides.caption !== undefined) payload.caption = overrides.caption;
    if (overrides.message !== undefined) payload.message = overrides.message;
    return {
      body: {
        event: overrides.event !== undefined ? overrides.event : 'message',
        payload,
      },
    };
  }

  // Test A: Manual Trigger defaults & direct AI chat prep + WA formatting
  {
    const staticData = {};
    const res = runCodeNode(wf, 'Context & Router Transkep (Code)', { inputJson: {}, staticData });
    const ctx = res[0].json;
    assert.strictEqual(ctx.isAuthorized, true, `${label}: manual test should be authorized`);
    assert.strictEqual(ctx.routeType, 'ai_chat', `${label}: manual test default route should be ai_chat`);
    assert.strictEqual(ctx.sessionId, 'transkep_ai_session_e1');
    assert(ctx.fullSystemPrompt.includes('Transkep AI'), `${label}: system prompt must identify as Transkep AI`);

    const prepOut = runCodeNode(wf, 'Siapkan Input AI Langsung (Code)', {
      nodeMap: { 'Context & Router Transkep (Code)': ctx },
    })[0].json;
    assert.strictEqual(prepOut.cleanPrompt, ctx.cleanPrompt);

    const waOut = runCodeNode(wf, 'Format Balasan Transkep AI (Code)', {
      inputJson: { output: '## Ringkasan\n**Status Aman** dan ### Langkah Berikutnya' },
      nodeMap: { 'Context & Router Transkep (Code)': ctx },
    })[0].json;
    assert(waOut.replyText.includes('🔷 Ringkasan'), `${label}: should convert ## heading`);
    assert(waOut.replyText.includes('*Status Aman*'), `${label}: should convert **bold** to *bold*`);
    assert(!waOut.replyText.includes('**'), `${label}: must strip double asterisks`);
    assert(waOut.replyText.includes('Transkep AI Assistant'), `${label}: footer must brand Transkep AI`);
  }

  // Test B: Conceptual Docker question must go to AI Chat, NOT SSH!
  {
    const ctx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({ body: 'Jelaskan kelebihan docker dibanding virtual machine dalam 3 poin' }),
    })[0].json;
    assert.strictEqual(ctx.isAuthorized, true);
    assert.strictEqual(ctx.routeType, 'ai_chat', `${label}: conceptual docker question should route to ai_chat`);
  }

  // Test C: Natural Indonesian Docker query & slash Docker commands -> instant report (wantsAiDockerAnalysis=false)
  for (const dockerMsg of [
    'kontainer apa saja yang jalan di docker',
    'cek docker sekarang',
    'docker ps',
    '/docker',
    '/server',
    '/status',
    '!server',
  ]) {
    const ctx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({ body: dockerMsg }),
    })[0].json;
    assert.strictEqual(ctx.isAuthorized, true, `${label}: '${dockerMsg}' should be authorized`);
    assert.strictEqual(ctx.routeType, 'docker', `${label}: '${dockerMsg}' must route to docker`);
    assert.strictEqual(ctx.wantsAiDockerAnalysis, false, `${label}: '${dockerMsg}' should use direct report without AI`);
  }

  // Test D: SSH Output Parsing (NDJSON from docker --format json, Legacy Pipe Fallback, Missing Stats, & SSH Win32 Error Hint)
  {
    const dockerCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({ body: 'kontainer apa saja yang jalan di docker' }),
    })[0].json;

    const psNdjson = [
      JSON.stringify({
        Names: 'transkep-n8n',
        State: 'running',
        Status: 'Up 3 days',
        Image: 'n8nio/n8n:latest',
        Ports: '0.0.0.0:5678->5678/tcp, [::]:5678->5678/tcp',
      }),
      JSON.stringify({
        Names: 'transkep-waha',
        State: 'running',
        Status: 'Up 3 days (healthy)',
        Image: 'devlikeapro/waha:latest',
        Ports: '0.0.0.0:3000->3000/tcp',
      }),
      JSON.stringify({
        Names: 'transkep-temp-job',
        State: 'exited',
        Status: 'Exited (1) 2 hours ago',
        Image: 'alpine:3.19',
        Ports: '',
      }),
    ].join('\r\n');

    const statsNdjson = [
      JSON.stringify({ Name: 'transkep-n8n', CPUPerc: '2.15%', MemUsage: '210MiB / 8GiB' }),
      JSON.stringify({ Name: 'transkep-waha', CPUPerc: '1.04%', MemUsage: '180MiB / 8GiB' }),
    ].join('\r\n');

    const reportOut = runCodeNode(wf, 'Format Laporan Kontainer Docker (Code)', {
      inputJson: { stdout: statsNdjson, stderr: '', code: 0 },
      nodeMap: {
        'Context & Router Transkep (Code)': dockerCtx,
        'SSH Cek Kontainer Docker': { stdout: psNdjson, stderr: '', code: 0 },
        'SSH Cek Resource Docker': { stdout: statsNdjson, stderr: '', code: 0 },
      },
    })[0].json;

    assert(reportOut.replyText.includes('Berjalan: *2*'), `${label}: must count 2 running containers`);
    assert(reportOut.replyText.includes('Berhenti/Lainnya: *1*'), `${label}: must count 1 stopped container`);
    assert(reportOut.replyText.includes('Total: *3*'), `${label}: must count 3 total containers`);
    assert(reportOut.replyText.includes('*transkep-n8n*'), `${label}: must list transkep-n8n`);
    assert(reportOut.replyText.includes('CPU: 2.15% | RAM: 210MiB / 8GiB'), `${label}: must include NDJSON stats`);
    assert(reportOut.replyText.includes('Port: 5678->5678/tcp') && !reportOut.replyText.includes('[::]:5678'), `${label}: must deduplicate IPv6/IPv4 ports`);
    assert(reportOut.replyText.includes('*transkep-temp-job* [exited]'), `${label}: must highlight exited container`);

    const errOut = runCodeNode(wf, 'Format Laporan Kontainer Docker (Code)', {
      inputJson: { stderr: 'The filename, directory name, or volume label syntax is incorrect.', code: 1 },
      nodeMap: {
        'Context & Router Transkep (Code)': dockerCtx,
        'SSH Cek Kontainer Docker': { stderr: 'The filename, directory name, or volume label syntax is incorrect.', code: 1 },
      },
    })[0].json;
    assert(errOut.replyText.includes('Gagal mengambil data Docker via SSH'), `${label}: SSH error must render diagnostic message`);
    assert(errOut.replyText.includes('Diagnosa Windows OpenSSH'), `${label}: Win32 Error 123 must include targeted Windows OpenSSH hint`);

    const noStatsOut = runCodeNode(wf, 'Format Laporan Kontainer Docker (Code)', {
      inputJson: {
        stdout: 'transkep-n8n|running|Up 1 hour|n8nio/n8n|\n---STATS--- \nNO_STATS',
        stderr: '',
        code: 0,
      },
      nodeMap: { 'Context & Router Transkep (Code)': dockerCtx },
    })[0].json;
    assert(noStatsOut.replyText.includes('CPU: - | RAM: -'), `${label}: legacy NO_STATS fallback must render '-' safely`);
  }

  // Test E: Docker + AI Analysis Routing & SSH-to-AI Prompt Injection
  for (const aiDockerMsg of ['/analisa docker', '/docker kenapa waha lambat?', 'analisa kenapa kontainer exited di docker']) {
    const ctx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({ body: aiDockerMsg }),
    })[0].json;
    assert.strictEqual(ctx.routeType, 'docker', `${label}: '${aiDockerMsg}' must fetch SSH first`);
    assert.strictEqual(ctx.wantsAiDockerAnalysis, true, `${label}: '${aiDockerMsg}' must set wantsAiDockerAnalysis=true`);

    const merged = runCodeNode(wf, 'Gabung Data Docker & Prompt AI (Code)', {
      inputJson: {},
      nodeMap: {
        'Context & Router Transkep (Code)': ctx,
        'SSH Cek Kontainer Docker': {
          stdout: JSON.stringify({ Names: 'transkep-n8n', State: 'running', Status: 'Up 5 hours', Image: 'n8nio/n8n', Ports: '5678->5678/tcp' }),
        },
        'SSH Cek Resource Docker': {
          stdout: JSON.stringify({ Name: 'transkep-n8n', CPUPerc: '5.0%', MemUsage: '300MiB / 8GiB' }),
        },
      },
    })[0].json;
    assert(merged.cleanPrompt.includes('transkep-n8n') && merged.cleanPrompt.includes('300MiB / 8GiB'));
    assert(merged.fullSystemPrompt.includes('Transkep AI'));
  }

  // Test F: Specialized Modes (/sk, /sop, /notulen) & Quick Replies (/menu, /reset epoch increment)
  {
    const skCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({ body: '/sk Pembentukan Tim IT' }),
    })[0].json;
    assert.strictEqual(skCtx.routeType, 'ai_chat');
    assert.strictEqual(skCtx.cleanPrompt, 'Pembentukan Tim IT');
    assert(skCtx.fullSystemPrompt.includes('Surat Keputusan'));

    const bareSopCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({ body: '/sop' }),
    })[0].json;
    assert.strictEqual(bareSopCtx.routeType, 'ai_chat');
    assert(bareSopCtx.cleanPrompt.length > 10);

    const staticData = {};
    const menuCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({ body: '/menu' }),
      staticData,
    })[0].json;
    assert.strictEqual(menuCtx.routeType, 'quick_reply');
    assert.strictEqual(menuCtx.quickAction, 'menu');
    const menuReply = runCodeNode(wf, 'Siapkan Balasan Cepat (Code)', {
      nodeMap: { 'Context & Router Transkep (Code)': menuCtx },
    })[0].json;
    assert(menuReply.replyText.includes('/docker') && menuReply.replyText.includes('TRANSKEP AI ASSISTANT'));

    const resetCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({ body: '/reset' }),
      staticData,
    })[0].json;
    assert.strictEqual(resetCtx.routeType, 'quick_reply');
    assert.strictEqual(resetCtx.quickAction, 'reset');
    assert.strictEqual(resetCtx.chatEpoch, 2);
    assert.strictEqual(resetCtx.sessionId, 'transkep_ai_session_e2');

    const afterResetCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({ body: 'Halo lagi' }),
      staticData,
    })[0].json;
    assert.strictEqual(afterResetCtx.sessionId, 'transkep_ai_session_e2');
  }

  // Test G: Whitelist & Anti-Loop Guards
  {
    assert.strictEqual(
      runCodeNode(wf, 'Context & Router Transkep (Code)', {
        inputJson: makeWebhookEvent({ fromMe: true, body: '/docker' }),
      })[0].json.isAuthorized,
      false,
      `${label}: must reject fromMe: true`
    );
    assert.strictEqual(
      runCodeNode(wf, 'Context & Router Transkep (Code)', {
        inputJson: makeWebhookEvent({ from: `${botPhone}@c.us`, body: 'echo' }),
      })[0].json.isAuthorized,
      false,
      `${label}: must reject bot self number`
    );
    assert.strictEqual(
      runCodeNode(wf, 'Context & Router Transkep (Code)', {
        inputJson: makeWebhookEvent({ from: '123456@g.us', body: '/docker' }),
      })[0].json.isAuthorized,
      false,
      `${label}: must reject group chats`
    );
    assert.strictEqual(
      runCodeNode(wf, 'Context & Router Transkep (Code)', {
        inputJson: makeWebhookEvent({ event: 'message.ack', body: 'hi' }),
      })[0].json.isAuthorized,
      false,
      `${label}: must ignore non-message events (message.ack)`
    );
    assert.strictEqual(
      runCodeNode(wf, 'Context & Router Transkep (Code)', {
        inputJson: makeWebhookEvent({ from: '628111222333@c.us', notifyName: 'Orang Asing', body: '/docker' }),
      })[0].json.isAuthorized,
      false,
      `${label}: must reject unknown external sender`
    );
    const lidCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({ from: '9988776655@lid', body: 'cek docker' }),
    })[0].json;
    if (label === 'example' || label.includes('.example.json')) {
      assert.strictEqual(lidCtx.isAuthorized, false, `${label}: unallowlisted @lid sender must be rejected`);
    } else {
      assert.strictEqual(lidCtx.isAuthorized, true, `${label}: must allow private @lid sender`);
      assert.strictEqual(lidCtx.replyChatId, adminChatId, `${label}: @lid should reply to admin @c.us chatId`);
    }
    assert(adminDigitsNoZero.length > 0);
  }

  // Test H: Multimodal WAHA GOWS — Captionless Image, /sk + PDF, Voice Note, Text, .docx/.xlsx, Failover & Guardrails
  {
    // H1: Captionless image with localhost URL -> normalized to http://waha:3000 & Gemini native inline_data
    const imgCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({
        body: '',
        hasMedia: true,
        media: {
          url: 'http://localhost:3000/api/files/default/img-001.jpg',
          mimetype: 'image/jpg',
          filename: null,
          error: null,
        },
      }),
    })[0].json;
    assert.strictEqual(imgCtx.isAuthorized, true, `${label}: captionless image must be authorized`);
    assert.strictEqual(imgCtx.hasMedia, true);
    assert.strictEqual(imgCtx.canDownloadMedia, true);
    assert.strictEqual(imgCtx.mediaDownloadUrl, 'http://waha:3000/api/files/default/img-001.jpg');
    assert.strictEqual(imgCtx.routeType, 'ai_chat');
    assert(imgCtx.cleanPrompt.includes('rangkum poin-poin penting'));

    const fakeImgBytes = Buffer.from('FAKEJPEGDATA123');
    const imgProc = (await runCodeNodeAsync(wf, 'Proses & Ekstrak Media (Code)', {
      inputJson: {},
      inputBinary: { data: { id: 'bin-img-1', mimeType: 'image/jpg', fileName: 'img-001.jpg', _buffer: fakeImgBytes } },
      nodeMap: { 'Context & Router Transkep (Code)': imgCtx },
    }))[0].json;
    assert.strictEqual(imgProc.needsGeminiMultimodal, true);
    assert.strictEqual(imgProc.readyForAgent, false);
    assert.strictEqual(imgProc.mediaCategory, 'image');
    assert.strictEqual(imgProc.geminiMultimodalBody.contents[0].parts[0].inline_data.mime_type, 'image/jpeg');
    assert.strictEqual(imgProc.geminiMultimodalBody.contents[0].parts[0].inline_data.data, fakeImgBytes.toString('base64'));

    // H2: PDF + /sk specialist caption + WAHA GOWS documentMessage -> Hybrid Stage 1 + Stage 2 -> Agent (strictNodes)
    const pdfCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({
        body: '/sk Cek kesesuaian konsideran SK ini',
        hasMedia: true,
        media: {
          url: 'http://127.0.0.1:3000/api/files/default/SK_Tim_IT_2026.pdf',
          mimetype: 'application/pdf',
          filename: 'SK_Tim_IT_2026.pdf',
        },
        _data: {
          Message: {
            documentMessage: {
              fileName: 'SK_Tim_IT_2026.pdf',
              mimetype: 'application/pdf',
              caption: '/sk Cek kesesuaian konsideran SK ini',
            },
          },
        },
      }),
    })[0].json;
    assert.strictEqual(pdfCtx.routeType, 'ai_chat');
    assert.strictEqual(pdfCtx.cleanPrompt, 'Cek kesesuaian konsideran SK ini');
    assert(pdfCtx.fullSystemPrompt.includes('Surat Keputusan'));
    assert.strictEqual(pdfCtx.mediaDownloadUrl, 'http://waha:3000/api/files/default/SK_Tim_IT_2026.pdf');

    const fakePdfBytes = Buffer.from('%PDF-1.4 MOCK SK CONTENT');
    const pdfProc = (await runCodeNodeAsync(wf, 'Proses & Ekstrak Media (Code)', {
      inputJson: {},
      inputBinary: { data: { data: fakePdfBytes.toString('base64'), mimeType: 'application/pdf', fileName: 'SK_Tim_IT_2026.pdf' } },
      nodeMap: { 'Context & Router Transkep (Code)': pdfCtx },
    }))[0].json;
    assert.strictEqual(pdfProc.needsGeminiMultimodal, true);
    assert.strictEqual(pdfProc.mediaCategory, 'pdf');
    assert.strictEqual(pdfProc.geminiMultimodalBody.contents[0].parts[0].inline_data.mime_type, 'application/pdf');

    const evalPrimaryOk = runCodeNode(wf, 'Evaluasi Hasil Multimodal (Code)', {
      inputJson: {
        candidates: [{ content: { parts: [{ thought: true, text: 'Membaca PDF...' }, { text: 'SK Tim IT 2026 ditandatangani Ketua PA Indramayu.' }] } }],
      },
      nodeMap: { 'Proses & Ekstrak Media (Code)': pdfProc },
      strictNodes: true,
    })[0].json;
    assert.strictEqual(evalPrimaryOk.needsFallback, false);
    assert(evalPrimaryOk.multimodalText.includes('SK Tim IT 2026'));

    const mergedPrimaryOk = runCodeNode(wf, 'Gabung Hasil Media ke Prompt AI (Code)', {
      inputJson: evalPrimaryOk,
      nodeMap: {
        'Context & Router Transkep (Code)': pdfCtx,
        'Proses & Ekstrak Media (Code)': pdfProc,
      },
      strictNodes: true,
    })[0].json;
    assert.strictEqual(mergedPrimaryOk.extractionOk, true);
    assert.strictEqual(mergedPrimaryOk.sessionId, pdfCtx.sessionId);
    assert(mergedPrimaryOk.cleanPrompt.includes('SK Tim IT 2026 ditandatangani'));
    assert(mergedPrimaryOk.cleanPrompt.includes('Cek kesesuaian konsideran SK ini'));

    // H3: Captionless PDF where WAHA GOWS echoes filename into payload.body -> stripped cleanly
    const echoedPdfCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({
        body: 'Laporan_Bulanan.pdf',
        hasMedia: true,
        media: {
          url: 'http://waha:3000/api/files/default/Laporan_Bulanan.pdf',
          mimetype: 'application/pdf',
          filename: 'Laporan_Bulanan.pdf',
        },
      }),
    })[0].json;
    assert.strictEqual(echoedPdfCtx.userCaption, '');
    assert(echoedPdfCtx.modeLabel.includes('Ringkasan Lampiran'));

    // H4: Voice Note audio/ogg; codecs=opus -> normalized to audio/ogg
    const vnCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({
        body: '',
        hasMedia: true,
        media: {
          url: '/api/files/default/vn-001.ogg',
          mimetype: 'audio/ogg; codecs=opus',
        },
      }),
    })[0].json;
    assert.strictEqual(vnCtx.mediaDownloadUrl, 'http://waha:3000/api/files/default/vn-001.ogg');
    const vnProc = (await runCodeNodeAsync(wf, 'Proses & Ekstrak Media (Code)', {
      inputJson: {},
      inputBinary: { data: { data: Buffer.from('OggS-mock').toString('base64'), mimeType: 'audio/ogg; codecs=opus', fileName: 'vn-001.ogg' } },
      nodeMap: { 'Context & Router Transkep (Code)': vnCtx },
    }))[0].json;
    assert.strictEqual(vnProc.needsGeminiMultimodal, true);
    assert.strictEqual(vnProc.mediaCategory, 'audio');
    assert.strictEqual(vnProc.geminiMultimodalBody.contents[0].parts[0].inline_data.mime_type, 'audio/ogg');

    // H5: Plain text / CSV attachment -> bypasses Gemini Multimodal HTTP, goes straight to Agent
    const txtCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({
        body: 'Tolong cek error log ini',
        hasMedia: true,
        media: { url: 'http://waha:3000/api/files/default/app.log', mimetype: 'text/plain', filename: 'app.log' },
      }),
    })[0].json;
    const txtProc = (await runCodeNodeAsync(wf, 'Proses & Ekstrak Media (Code)', {
      inputJson: {},
      inputBinary: { data: { data: Buffer.from('[ERROR] Timeout DB 5000ms').toString('base64'), mimeType: 'text/plain', fileName: 'app.log' } },
      nodeMap: { 'Context & Router Transkep (Code)': txtCtx },
    }))[0].json;
    assert.strictEqual(txtProc.needsGeminiMultimodal, false);
    assert.strictEqual(txtProc.readyForAgent, true);
    assert.strictEqual(txtProc.mediaCategory, 'text');
    assert(txtProc.cleanPrompt.includes('[ERROR] Timeout DB 5000ms'));
    assert(txtProc.cleanPrompt.includes('Tolong cek error log ini'));

    // H6: Word (.docx) & Excel (.xlsx) ZIP decompression + XML extraction via DecompressionStream
    const docxZip = buildMinimalZipBuffer({
      'word/document.xml':
        '<?xml version="1.0"?><w:document><w:body><w:p><w:r><w:t>Surat Keputusan Ketua PA Indramayu</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Nama</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Jabatan</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>',
    });
    const docxCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({
        body: 'Ringkas isi dokumen Word ini',
        hasMedia: true,
        media: {
          url: 'http://waha:3000/api/files/default/Draf_SK.docx',
          mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          filename: 'Draf_SK.docx',
        },
      }),
    })[0].json;
    const docxProc = (await runCodeNodeAsync(wf, 'Proses & Ekstrak Media (Code)', {
      inputJson: {},
      inputBinary: { data: { _buffer: docxZip, mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', fileName: 'Draf_SK.docx' } },
      nodeMap: { 'Context & Router Transkep (Code)': docxCtx },
    }))[0].json;
    assert.strictEqual(docxProc.needsGeminiMultimodal, false);
    assert.strictEqual(docxProc.readyForAgent, true);
    assert.strictEqual(docxProc.mediaCategory, 'docx');
    assert(docxProc.cleanPrompt.includes('Surat Keputusan Ketua PA Indramayu'));
    assert(docxProc.cleanPrompt.includes('Nama | Jabatan'));

    const xlsxZip = buildMinimalZipBuffer({
      'xl/sharedStrings.xml': '<sst><si><t>Pegawai</t></si><si><t>Dedi Sopiyan</t></si></sst>',
      'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Nilai</t></is></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>98</v></c></row></sheetData></worksheet>',
    });
    const xlsxCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({
        body: '',
        hasMedia: true,
        media: { url: 'http://waha:3000/api/files/default/Rekap.xlsx', mimetype: 'application/octet-stream', filename: 'Rekap.xlsx' },
      }),
    })[0].json;
    const xlsxProc = (await runCodeNodeAsync(wf, 'Proses & Ekstrak Media (Code)', {
      inputJson: {},
      inputBinary: { data: { _buffer: xlsxZip, mimeType: 'application/octet-stream', fileName: 'Rekap.xlsx' } },
      nodeMap: { 'Context & Router Transkep (Code)': xlsxCtx },
    }))[0].json;
    assert.strictEqual(xlsxProc.readyForAgent, true);
    assert.strictEqual(xlsxProc.mediaCategory, 'xlsx');
    assert(xlsxProc.cleanPrompt.includes('Pegawai | Nilai') && xlsxProc.cleanPrompt.includes('Dedi Sopiyan | 98'));

    // H7: Primary Gemini 503 -> Failover to 3.5-flash-lite -> Recover, AND double failure -> Error message (strictNodes)
    const evalFail503 = runCodeNode(wf, 'Evaluasi Hasil Multimodal (Code)', {
      inputJson: { error: { message: '503 Service Unavailable' } },
      nodeMap: { 'Proses & Ekstrak Media (Code)': pdfProc },
      strictNodes: true,
    })[0].json;
    assert.strictEqual(evalFail503.needsFallback, true);
    assert(evalFail503.geminiMultimodalBody);

    const mergedFallbackOk = runCodeNode(wf, 'Gabung Hasil Media ke Prompt AI (Code)', {
      inputJson: { candidates: [{ content: { parts: [{ text: 'Pulih lewat gemini-3.5-flash-lite.' }] } }] },
      nodeMap: {
        'Context & Router Transkep (Code)': pdfCtx,
        'Proses & Ekstrak Media (Code)': pdfProc,
      },
      strictNodes: true,
    })[0].json;
    assert.strictEqual(mergedFallbackOk.extractionOk, true);
    assert(mergedFallbackOk.cleanPrompt.includes('Pulih lewat gemini-3.5-flash-lite.'));

    const doubleFailOut = runCodeNode(wf, 'Gabung Hasil Media ke Prompt AI (Code)', {
      inputJson: { error: { message: 'Quota exceeded' } },
      nodeMap: {
        'Context & Router Transkep (Code)': pdfCtx,
        'Proses & Ekstrak Media (Code)': pdfProc,
      },
      strictNodes: true,
    })[0].json;
    assert.strictEqual(doubleFailOut.extractionOk, false);
    const doubleFailReply = runCodeNode(wf, 'Siapkan Pesan Error Media (Code)', {
      inputJson: doubleFailOut,
      nodeMap: { 'Context & Router Transkep (Code)': pdfCtx },
      strictNodes: true,
    })[0].json;
    assert(doubleFailReply.replyText.includes('Quota exceeded') && doubleFailReply.replyText.includes('Kendala Membaca Lampiran'));

    // H8: Guardrails (Video blocked, Missing media.url diagnostic, >15 MB blocked, Legacy .doc guidance)
    const vidCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({
        body: '',
        hasMedia: true,
        media: { url: 'http://waha:3000/api/files/default/video.mp4', mimetype: 'video/mp4', filename: 'video.mp4' },
      }),
    })[0].json;
    assert.strictEqual(vidCtx.isAuthorized, true);
    assert.strictEqual(vidCtx.canDownloadMedia, false);
    const vidReply = runCodeNode(wf, 'Siapkan Pesan Error Media (Code)', {
      inputJson: vidCtx,
      nodeMap: { 'Context & Router Transkep (Code)': vidCtx },
      strictNodes: true,
    })[0].json;
    assert(vidReply.replyText.includes('Format *video* saat ini belum diaktifkan'));

    const noUrlCtx = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({
        body: '',
        hasMedia: true,
        media: { url: null, mimetype: 'image/jpeg', error: 'Media download disabled' },
      }),
    })[0].json;
    assert.strictEqual(noUrlCtx.canDownloadMedia, false);
    assert(noUrlCtx.mediaPreError.includes('WHATSAPP_DOWNLOAD_MEDIA=true'));

    const bigProc = (await runCodeNodeAsync(wf, 'Proses & Ekstrak Media (Code)', {
      inputJson: {},
      inputBinary: { data: { _buffer: Buffer.alloc(16 * 1024 * 1024), mimeType: 'application/pdf', fileName: 'Besar.pdf' } },
      nodeMap: { 'Context & Router Transkep (Code)': pdfCtx },
    }))[0].json;
    assert.strictEqual(bigProc.needsGeminiMultimodal, false);
    assert.strictEqual(bigProc.readyForAgent, false);
    assert(bigProc.mediaErrorMessage.includes('15 MB'));

    const legacyDocProc = (await runCodeNodeAsync(wf, 'Proses & Ekstrak Media (Code)', {
      inputJson: {},
      inputBinary: { data: { _buffer: Buffer.from('OLD_DOC_BINARY'), mimeType: 'application/msword', fileName: 'SuratLama.doc' } },
      nodeMap: { 'Context & Router Transkep (Code)': pdfCtx },
    }))[0].json;
    assert.strictEqual(legacyDocProc.readyForAgent, false);
    assert(legacyDocProc.mediaErrorMessage.includes('PDF'));

    // H9: /menu output includes multimodal capabilities
    const menuCtx2 = runCodeNode(wf, 'Context & Router Transkep (Code)', {
      inputJson: makeWebhookEvent({ body: '/menu' }),
    })[0].json;
    const menuReply2 = runCodeNode(wf, 'Siapkan Balasan Cepat (Code)', {
      nodeMap: { 'Context & Router Transkep (Code)': menuCtx2 },
    })[0].json;
    assert(menuReply2.replyText.includes('Baca Lampiran Multimodal') && menuReply2.replyText.includes('.docx'));
  }
}

const aiAssistantBehaviorPromise = (async () => {
  // Substitute synthetic numeric placeholders on a clone of exampleWf so hardened digit-only sender checks can execute.
  const testExampleWf = JSON.parse(
    JSON.stringify(exampleWf)
      .replaceAll('<GANTI_WA_ADMIN_CHAT_ID>', '6281234567890@c.us')
      .replaceAll('<GANTI_NO_WA_ADMIN_TANPA_NOL>', '81234567890')
      .replaceAll('<GANTI_NO_WA_BOT>', '6289876543210')
      .replaceAll('<GANTI_ADMIN_WA_LID>', '1122334455@lid')
  );
  await runBehaviorSuite(testExampleWf, {
    adminChatId: '6281234567890@c.us',
    adminDigitsNoZero: '81234567890',
    botPhone: '6289876543210',
    label: 'example',
  });
  // Verify allowlisted @lid is accepted and unreplaced blueprint remains fail-closed.
  const allowlistedLidCtx = runCodeNode(testExampleWf, 'Context & Router Transkep (Code)', {
    inputJson: { body: { event: 'message', payload: { from: '1122334455@lid', fromMe: false, body: 'cek docker' } } },
  })[0].json;
  assert.strictEqual(allowlistedLidCtx.isAuthorized, true, 'example: allowlisted @lid sender must be authorized');
  assert.strictEqual(allowlistedLidCtx.replyChatId, '6281234567890@c.us', 'example: allowlisted @lid must reply to admin @c.us');
  const unconfiguredCtx = runCodeNode(exampleWf, 'Context & Router Transkep (Code)', {
    inputJson: { body: { event: 'message', payload: { from: '6281234567890@c.us', fromMe: false, body: '/docker' } } },
  })[0].json;
  assert.strictEqual(unconfiguredCtx.isAuthorized, false, 'example: unconfigured placeholder blueprint must fail closed');

  if (hasLive) {
    const stopTypingNode = liveWf.nodes.find((n) => n.name === 'Context & Router Transkep (Code)');
    const chatIdMatch = stopTypingNode.parameters.jsCode.match(/replyChatId\s*=\s*rawFrom\.endsWith\('@c\.us'\)\s*\?\s*rawFrom\s*:\s*'([^']+)'/);
    const noZeroMatch = stopTypingNode.parameters.jsCode.match(/rawJsonStr\.includes\('([^']+)'\)/);
    const botMatch = stopTypingNode.parameters.jsCode.match(/isBotSelf\s*=\s*rawFrom\.includes\('([^']+)'\)/);
    assert(chatIdMatch && noZeroMatch && botMatch, 'Could not extract live runtime IDs from Context & Router node');
    await runBehaviorSuite(liveWf, {
      adminChatId: chatIdMatch[1],
      adminDigitsNoZero: noZeroMatch[1],
      botPhone: botMatch[1],
      label: 'live',
    });
  }

  console.log(`[PASS] Behavioral VM simulation passed for ${hasLive ? 'example + live local' : 'example CI'} Transkep AI Assistant workflows.`);
})();

// =========================================================================
// 3. Validate Tahap 140 Workflow: Transkep AI Notulen Rapat (Audio -> JSON)
// =========================================================================
const notulenExPath = 'n8n/transkep-ai-notulen.example.json';
const notulenLivePath = 'n8n/transkep-ai-notulen.json';

assert(fs.existsSync(notulenExPath), `Missing ${notulenExPath}`);
const notulenExRaw = fs.readFileSync(notulenExPath, 'utf8');
const notulenExWf = JSON.parse(notulenExRaw);

function validateNotulenWorkflowTopology(wf, rawText, label) {
  assert.strictEqual(wf.name, 'Transkep AI Notulen Rapat', `${label}: workflow name must be 'Transkep AI Notulen Rapat'`);
  assert(!/zet+bot+/i.test(rawText), `${label}: must not contain zet+bot branding`);
  assert(!rawText.includes('.item.json'), `${label}: must avoid fragile .item.json references`);

  const byName = new Map();
  const byId = new Map();
  for (const n of wf.nodes) {
    assert(n.id && !byId.has(n.id), `${label}: duplicate/missing id on ${n.name}`);
    assert(n.name && !byName.has(n.name), `${label}: duplicate/missing name ${n.name}`);
    byId.set(n.id, n);
    byName.set(n.name, n);
    if (n.type === 'n8n-nodes-base.code') {
      new vm.Script(`(async function(){\n${n.parameters.jsCode}\n})()`, { filename: `${label}:${n.name}` });
    }
  }
  assert.strictEqual(wf.nodes.length, 52, `${label}: expected 52 nodes`);

  for (const [srcName, connGroups] of Object.entries(wf.connections || {})) {
    assert(byName.has(srcName), `${label}: missing connection source ${srcName}`);
    for (const branches of Object.values(connGroups)) {
      for (const branch of branches) {
        for (const edge of branch) {
          assert(byName.has(edge.node), `${label}: missing connection target ${edge.node}`);
        }
      }
    }
  }

  const webhookNode = byName.get('1. Webhook AI Notulen Rapat');
  assert(webhookNode && webhookNode.parameters.path === 'transkep-ai-notulen', `${label}: webhook path must be transkep-ai-notulen`);
  assert.strictEqual(webhookNode.parameters.responseMode, 'responseNode', `${label}: webhook must use responseNode`);

  const geminiHttp = byName.get('Panggil Gemini Multimodal API (HTTP)');
  assert(geminiHttp && String(geminiHttp.parameters.url).includes('models/gemini-3.5-flash-lite:generateContent'), `${label}: sync HTTP node must invoke models/gemini-3.5-flash-lite`);
  assert.strictEqual(geminiHttp.parameters.authentication, 'predefinedCredentialType', `${label}: Gemini HTTP node must use predefinedCredentialType`);
  assert.strictEqual(geminiHttp.parameters.nodeCredentialType, 'googlePalmApi', `${label}: Gemini HTTP node must bind googlePalmApi credential`);
  assert(geminiHttp.credentials && geminiHttp.credentials.googlePalmApi && geminiHttp.credentials.googlePalmApi.id, `${label}: Gemini HTTP node missing googlePalmApi credentials`);
  assert.strictEqual(geminiHttp.parameters.options.timeout, 180000, `${label}: sync HTTP timeout must be 180000 ms`);
  assert.strictEqual(geminiHttp.retryOnFail, true, `${label}: sync HTTP node must set retryOnFail: true`);
  assert(geminiHttp.maxTries >= 3, `${label}: sync HTTP node must set maxTries >= 3`);
  assert.strictEqual(geminiHttp.continueOnFail, true, `${label}: Gemini HTTP node must set continueOnFail: true`);

  const fileUriHttp = byName.get('Panggil Gemini FileURI API (HTTP)');
  assert(
    fileUriHttp && String(fileUriHttp.parameters.url).includes('models/gemini-3.5-flash-lite:generateContent'),
    `${label}: Pass 1 FileURI HTTP node must use models/gemini-3.5-flash-lite:generateContent`
  );
  assert.strictEqual(fileUriHttp.parameters.options.timeout, 240000, `${label}: Pass 1 FileURI timeout must be 240000 ms`);

  const pass1ClipHttp = byName.get('Panggil Gemini Pass 1 Klip (HTTP)');
  assert(
    pass1ClipHttp && String(pass1ClipHttp.parameters.url).includes('primaryModelUrl'),
    `${label}: Pass 1 Klip HTTP node must bind $json.primaryModelUrl`
  );
  assert.strictEqual(pass1ClipHttp.parameters.options.timeout, 240000, `${label}: Pass 1 Klip timeout must be 240000 ms`);
  assert.strictEqual(pass1ClipHttp.parameters.options.batching.batch.batchSize, 1, `${label}: Pass 1 Klip must set batchSize: 1`);
  assert.strictEqual(pass1ClipHttp.parameters.options.batching.batch.batchInterval, 5000, `${label}: Pass 1 Klip must set batchInterval: 5000`);
  assert.strictEqual(pass1ClipHttp.continueOnFail, true);

  const failoverClipHttp = byName.get('Failover Klip ke Model Cadangan (HTTP)');
  assert(
    failoverClipHttp && String(failoverClipHttp.parameters.url).includes('failoverModelUrl'),
    `${label}: Failover Klip HTTP node must bind $json.failoverModelUrl`
  );
  assert.strictEqual(failoverClipHttp.parameters.options.timeout, 240000, `${label}: Failover Klip timeout must be 240000 ms`);
  assert.strictEqual(failoverClipHttp.parameters.options.batching.batch.batchSize, 1, `${label}: Failover Klip must set batchSize: 1`);
  assert.strictEqual(failoverClipHttp.parameters.options.batching.batch.batchInterval, 6000, `${label}: Failover Klip must set batchInterval: 6000`);
  assert.strictEqual(failoverClipHttp.continueOnFail, true);

  const pass2Http = byName.get('Panggil Gemini Pass 2 Editor Notulis (HTTP)');
  assert(
    pass2Http && String(pass2Http.parameters.url).includes('pass2ModelUrl') && String(pass2Http.parameters.url).includes('models/gemini-3.5-flash-lite:generateContent'),
    `${label}: Pass 2 HTTP node must bind dynamic $json.pass2ModelUrl defaulting to models/gemini-3.5-flash-lite`
  );
  assert(pass2Http.maxTries >= 3, `${label}: Pass 2 HTTP node must set maxTries >= 3`);
  assert.strictEqual(pass2Http.parameters.options.timeout, 240000, `${label}: Pass 2 timeout must be 240000 ms`);

  for (const sshName of ['SSH Buat Folder Audio', 'SSH FFmpeg Kompres & Potong 10 Menit', 'SSH Bersihkan Audio Sementara']) {
    const sshNode = byName.get(sshName);
    assert(sshNode && sshNode.type === 'n8n-nodes-base.ssh', `${label}: missing SSH node ${sshName}`);
    assert.strictEqual(sshNode.parameters.cwd, '={{ "" }}', `${label}: ${sshName} cwd must evaluate to empty string`);
    assert.strictEqual(sshNode.continueOnFail, true, `${label}: ${sshName} must set continueOnFail: true`);
    assert(sshNode.credentials && sshNode.credentials.sshPassword && sshNode.credentials.sshPassword.id, `${label}: ${sshName} missing sshPassword credentials`);
    assert(!String(sshNode.parameters.command).includes('"'), `${label}: ${sshName} command must avoid double quotes for Windows OpenSSH`);
  }
  const ffmpegSplitNode = byName.get('SSH FFmpeg Kompres & Potong 10 Menit');
  assert(String(ffmpegSplitNode.parameters.command).includes('-segment_time 600'), `${label}: FFmpeg command must segment into 600s (10-min) clips`);

  const writeDisk = byName.get('Simpan Audio ke Disk');
  assert(writeDisk && writeDisk.type === 'n8n-nodes-base.readWriteFile' && writeDisk.parameters.operation === 'write', `${label}: missing Simpan Audio ke Disk`);
  const readDisk = byName.get('Baca Klip MP3 dari Disk');
  assert(readDisk && readDisk.type === 'n8n-nodes-base.readWriteFile' && readDisk.parameters.operation === 'read', `${label}: missing Baca Klip MP3 dari Disk`);

  const ifNode = byName.get('Otorisasi Webhook Valid? (IF)');
  assert(ifNode && wf.connections['Otorisasi Webhook Valid? (IF)'].main.length === 2, `${label}: Auth IF node must have 2 branches`);

  for (const retryNodeName of [
    'Download Audio dari Google Drive',
    'Start Gemini Files Resumable Session (HTTP)',
    'Upload Binary ke Gemini Files API (HTTP)',
    'Kirim Hasil ke Callback GAS (HTTP)',
  ]) {
    const rn = byName.get(retryNodeName);
    assert(rn, `${label}: missing retry-hardened node ${retryNodeName}`);
    assert.strictEqual(rn.retryOnFail, true, `${label}: ${retryNodeName} must enable retryOnFail`);
    assert(rn.maxTries >= 3, `${label}: ${retryNodeName} must set maxTries >= 3`);
    assert(
      rn.waitBetweenTries > 0 && rn.waitBetweenTries <= 5000,
      `${label}: ${retryNodeName} waitBetweenTries must be within 1..5000 ms`
    );
    assert.strictEqual(rn.continueOnFail, true, `${label}: ${retryNodeName} must keep continueOnFail: true`);
  }

  const dlIf = byName.get('Download Drive Berhasil? (IF)');
  assert(dlIf && dlIf.type === 'n8n-nodes-base.if', `${label}: missing Download Drive Berhasil? (IF)`);
  assert.strictEqual(
    wf.connections['Siapkan Direktori Kerja Audio (Code)'].main[0][0].node,
    'Download Drive Berhasil? (IF)',
    `${label}: Siapkan Direktori Kerja Audio (Code) must connect to Download Drive Berhasil? (IF)`
  );
  const dlConns = wf.connections['Download Drive Berhasil? (IF)'].main;
  assert.strictEqual(dlConns.length, 2, `${label}: Download Drive Berhasil? (IF) must have 2 branches`);
  assert.strictEqual(dlConns[0][0].node, 'SSH Buat Folder Audio', `${label}: Download OK branch must route to SSH Buat Folder Audio`);
  assert.strictEqual(
    dlConns[1][0].node,
    'Siapkan Callback Error Upload (Code)',
    `${label}: Download failed branch must short-circuit to Siapkan Callback Error Upload (Code)`
  );
}

validateNotulenWorkflowTopology(notulenExWf, notulenExRaw, 'transkep-ai-notulen.example.json');
assert(!/"sshPassword"\s*:\s*\{\s*"id"\s*:\s*"(?!<GANTI_)[^"]+"/.test(notulenExRaw), 'Notulen example leaked SSH credential id');
for (const ph of ['<GANTI_TRANSKEP_WEBHOOK_KEY>', '<GANTI_GEMINI_CREDENTIAL_ID>', '<GANTI_SSH_CREDENTIAL_ID>', '<GANTI_N8N_INSTANCE_ID>', '<GANTI_WORKFLOW_ID>', '<GANTI_GAS_DEPLOYMENT_ID>', '<GANTI_GOOGLE_SERVICE_ACCOUNT_CREDENTIAL_ID>']) {
  assert(notulenExRaw.includes(ph), `Notulen example missing placeholder: ${ph}`);
}

const hasNotulenLive = fs.existsSync(notulenLivePath);
let notulenLiveWf = null;
if (hasNotulenLive) {
  const notulenLiveRaw = fs.readFileSync(notulenLivePath, 'utf8');
  assert(!/<GANTI_[A-Z0-9_]+>/.test(notulenLiveRaw), 'Live transkep-ai-notulen.json must not contain <GANTI_...> placeholders');
  notulenLiveWf = JSON.parse(notulenLiveRaw);
  validateNotulenWorkflowTopology(notulenLiveWf, notulenLiveRaw, 'transkep-ai-notulen.json');
  assert.strictEqual(notulenLiveWf.nodes.length, notulenExWf.nodes.length, 'Live & example Notulen workflows must have identical node count');
  assert.deepStrictEqual(notulenLiveWf.connections, notulenExWf.connections, 'Live & example Notulen workflow connections must be identical');
}

// VM simulations for Notulen workflow Code nodes (both example & live)
async function runNotulenBehaviorSuite(wf, expectedSecret, wfLabel) {
  const manualOut = runCodeNode(wf, 'Validasi & Siapkan Prompt Notulen (Code)', { inputJson: {} })[0].json;
  assert.strictEqual(manualOut.isAuthorized, true, `${wfLabel}: Manual execution must be authorized`);
  assert.strictEqual(manualOut.isManualTest, true);
  assert.strictEqual(manualOut.geminiRequestBody.generationConfig.responseMimeType, 'application/json');
  assert.strictEqual(manualOut.geminiRequestBody.generationConfig.thinkingConfig.thinkingLevel, 'low');
  assert.strictEqual(manualOut.geminiRequestBody.generationConfig.temperature, undefined);

  const unauthOut = runCodeNode(wf, 'Validasi & Siapkan Prompt Notulen (Code)', {
    inputJson: { body: { secret_key: 'WRONG', id_rapat: 'RPT-1', agenda: 'Tes' } },
  })[0].json;
  assert.strictEqual(unauthOut.isAuthorized, false, `${wfLabel}: Wrong secret_key must fail authorization`);

  const authAudioOut = runCodeNode(wf, 'Validasi & Siapkan Prompt Notulen (Code)', {
    inputJson: {
      body: {
        secret_key: expectedSecret,
        id_rapat: 'RPT-2026-140',
        agenda: 'Evaluasi Kinerja Bulanan',
        hari_tanggal: 'Rabu, 18 November 2026',
        tempat: 'Ruang Sidang Utama',
        pemimpin: 'Ketua',
        notulis: 'Dedi Sopiyan, S.H.',
        peserta_list: [{ nip: '197901012003011008', nama: 'Agus Salim, S.Ag.', jabatan: 'Sekretaris' }],
        transcript_text: 'Pembahasan sarana sidang.',
        audio_base64: 'data:audio/webm;base64,UklGRiQAAABXQVZF',
        audio_mime_type: 'audio/webm',
      },
    },
  })[0].json;
  assert.strictEqual(authAudioOut.isAuthorized, true, `${wfLabel}: Valid secret_key must pass authorization`);
  assert.strictEqual(authAudioOut.audioAttached, true);
  assert.strictEqual(authAudioOut.geminiRequestBody.contents[0].parts[0].inline_data.mime_type, 'audio/webm');
  assert.strictEqual(authAudioOut.geminiRequestBody.contents[0].parts[0].inline_data.data, 'UklGRiQAAABXQVZF');

  const parsedOut = runCodeNode(wf, 'Parse & Normalisasi JSON Notula (Code)', {
    inputJson: {
      candidates: [
        {
          content: {
            parts: [
              {
                text: '```json\n' + JSON.stringify({
                  dasar_opsional: 'Surat Edaran Sekretaris MA',
                  pengarahan_umum: 'Pimpinan mengarahkan percepatan pelaporan.',
                  kesimpulan: 'Seluruh unit wajib lapor tepat waktu.',
                  transkrip_ringkas: 'Ketua membuka rapat lalu Sekretaris melaporkan progres.',
                  pembahasan: [
                    {
                      pembicara_nama: 'Agus Salim, S.Ag. (Sekretaris)',
                      pembicara_nip: '197901012003011008',
                      pembicara_jabatan: 'Sekretaris',
                      uraian: ['Laporan realisasi anggaran triwulan IV', 'Identifikasi kebutuhan ATK'],
                      tindak_lanjut: ['Susun revisi halaman III DIPA'],
                      target: 'Revisi DIPA selesai 100%',
                      penanggung_jawab: 'Kasubbag Keuangan',
                      tanggal_penyelesaian: '25 November 2026',
                    },
                  ],
                }) + '\n```',
              },
            ],
          },
        },
      ],
    },
    nodeMap: { 'Validasi & Siapkan Prompt Notulen (Code)': authAudioOut },
  })[0].json;

  assert.strictEqual(parsedOut.status, 'success');
  assert.strictEqual(parsedOut.id_rapat, 'RPT-2026-140');
  assert(parsedOut.data.pengarahan_umum.includes('percepatan pelaporan'));
  assert.strictEqual(parsedOut.data.pembahasan.length, 1);
  assert.strictEqual(parsedOut.data.pembahasan[0].uraian_text, '1. Laporan realisasi anggaran triwulan IV\n2. Identifikasi kebutuhan ATK');
  assert.strictEqual(parsedOut.data.pembahasan[0].target, 'Revisi DIPA selesai 100%');

  const errParsed = runCodeNode(wf, 'Parse & Normalisasi JSON Notula (Code)', {
    inputJson: { error: { message: 'Quota exceeded' } },
    nodeMap: { 'Validasi & Siapkan Prompt Notulen (Code)': authAudioOut },
  })[0].json;
  assert.strictEqual(errParsed.status, 'error');
  assert(errParsed.message.includes('Quota exceeded'));

  // Async Drive + Gemini Files API simulation
  const asyncDriveOut = runCodeNode(wf, 'Validasi & Siapkan Prompt Notulen (Code)', {
    inputJson: {
      body: {
        secret_key: expectedSecret,
        event: 'AI_NOTULEN_RAPAT_ASYNC',
        async_mode: true,
        job_id: 'AINOT-TEST-99',
        callback_url: 'https://script.google.com/macros/s/MOCK/exec',
        id_rapat: 'RPT-2026-146',
        agenda: 'Rapat Panitera Pengganti',
        audio_drive_file_id: '1DriveAudio73MbFileId12345',
        audio_file_name: 'Rapat_PP.m4a',
        audio_mime_type: 'audio/x-m4a',
        audio_size_bytes: 77000000,
      },
    },
  })[0].json;
  assert.strictEqual(asyncDriveOut.isAuthorized, true);
  assert.strictEqual(asyncDriveOut.isAsyncDriveAudio, true);
  assert.strictEqual(asyncDriveOut.audioMimeType, 'audio/mp4');

  const upCheckOut = runCodeNode(wf, 'Cek Upload & Siapkan Gemini FileURI (Code)', {
    inputJson: {
      file: {
        name: 'files/gemini-audio-146',
        uri: 'https://generativelanguage.googleapis.com/v1beta/files/gemini-audio-146',
        state: 'ACTIVE',
        mimeType: 'audio/mp4',
      },
    },
    nodeMap: {
      'Validasi & Siapkan Prompt Notulen (Code)': asyncDriveOut,
      'Start Gemini Files Resumable Session (HTTP)': { statusCode: 200, headers: { 'x-goog-upload-url': 'https://upload' } },
      'Download Audio dari Google Drive': { ok: true },
    },
  })[0].json;
  assert.strictEqual(upCheckOut.uploadOk, true);
  assert.strictEqual(upCheckOut.fileState, 'PROCESSING', `${wfLabel}: >10 MB audio must force initial PROCESSING wait cycle even when Files API responds ACTIVE`);

  const smallUpCheckOut = runCodeNode(wf, 'Cek Upload & Siapkan Gemini FileURI (Code)', {
    inputJson: {
      file: {
        name: 'files/gemini-audio-small',
        uri: 'https://generativelanguage.googleapis.com/v1beta/files/gemini-audio-small',
        state: 'ACTIVE',
        mimeType: 'audio/mp4',
      },
    },
    nodeMap: {
      'Validasi & Siapkan Prompt Notulen (Code)': { ...asyncDriveOut, audioSizeBytes: 5000000 },
      'Start Gemini Files Resumable Session (HTTP)': { statusCode: 200, headers: { 'x-goog-upload-url': 'https://upload' } },
      'Download Audio dari Google Drive': { ok: true },
    },
  })[0].json;
  assert.strictEqual(smallUpCheckOut.fileState, 'ACTIVE', `${wfLabel}: <=10 MB audio stays ACTIVE immediately`);

  const payloadFileUriOut = runCodeNode(wf, 'Siapkan Payload Gemini FileURI (Code)', {
    inputJson: {
      ...upCheckOut,
      fileState: 'ACTIVE',
    },
    nodeMap: { 'Validasi & Siapkan Prompt Notulen (Code)': asyncDriveOut },
  })[0].json;
  assert.strictEqual(payloadFileUriOut.geminiRequestBody.contents[0].parts[0].file_data.file_uri, 'https://generativelanguage.googleapis.com/v1beta/files/gemini-audio-146');

  const cbAsyncOut = runCodeNode(wf, 'Parse & Siapkan Callback Async (Code)', {
    inputJson: {
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              dasar_opsional: '',
              pengarahan_umum: 'Evaluasi kepaniteraan berjalan lancar.',
              kesimpulan: 'Selesai tepat waktu.',
              transkrip_ringkas: 'Ringkasan',
              pembahasan: [{
                pembicara_nama: 'Agus Salim, S.Ag.',
                uraian: ['Poin 1'],
                tindak_lanjut: ['Aksi 1'],
                target: '100%',
                penanggung_jawab: 'Panitera',
                tanggal_penyelesaian: 'Segera',
              }],
            }),
          }],
        },
      }],
    },
    nodeMap: {
      'Validasi & Siapkan Prompt Notulen (Code)': asyncDriveOut,
      'Siapkan Payload Gemini FileURI (Code)': payloadFileUriOut,
    },
  })[0].json;
  assert.strictEqual(cbAsyncOut.callbackPayload.action, 'callbackAiNotulenJob');
  assert.strictEqual(cbAsyncOut.callbackPayload.job_id, 'AINOT-TEST-99');
  assert.strictEqual(cbAsyncOut.callbackPayload.status, 'success');
  assert.strictEqual(cbAsyncOut.geminiFileName, 'files/gemini-audio-146');

  // Tahap 147: FFmpeg 100MB gate + binary fallback + 2-Pass Smart Merge + SKB 2026-2027 Workday Calculator
  const big150MbOut = runCodeNode(wf, 'Validasi & Siapkan Prompt Notulen (Code)', {
    inputJson: {
      body: {
        secret_key: expectedSecret,
        event: 'AI_NOTULEN_RAPAT_ASYNC',
        async_mode: true,
        job_id: 'AINOT-TEST-147',
        id_rapat: 'RPT-2026-147',
        agenda: 'Rapat Ruang Media Center',
        tgl_rapat_iso: '2026-03-17',
        ai_mode: 'merge',
        existing_draft: { pengarahan_umum: 'Draf awal', pembahasan: [{ pembicara_nama: 'Ketua', items: [{ uraian: 'Upload putusan' }] }] },
        audio_drive_file_id: '1DriveAudio150Mb',
        audio_file_name: 'Rapat_Panjang.m4a',
        audio_mime_type: 'audio/mp4',
        audio_size_bytes: 150000000,
      },
    },
  })[0].json;
  const small15MbOut = runCodeNode(wf, 'Validasi & Siapkan Prompt Notulen (Code)', {
    inputJson: {
      body: {
        secret_key: expectedSecret,
        event: 'AI_NOTULEN_RAPAT_ASYNC',
        async_mode: true,
        job_id: 'AINOT-TEST-15M',
        id_rapat: 'RPT-2026-15M',
        audio_drive_file_id: '1DriveAudio15Mb',
        audio_file_name: 'Rapat_Singkat.m4a',
        audio_mime_type: 'audio/mp4',
        audio_size_bytes: 15000000,
      },
    },
  })[0].json;
  const wav30MbOut = runCodeNode(wf, 'Validasi & Siapkan Prompt Notulen (Code)', {
    inputJson: {
      body: {
        secret_key: expectedSecret,
        event: 'AI_NOTULEN_RAPAT_ASYNC',
        async_mode: true,
        job_id: 'AINOT-TEST-30WAV',
        id_rapat: 'RPT-2026-WAV',
        audio_drive_file_id: '1DriveAudio30MbWav',
        audio_file_name: 'Rapat.wav',
        audio_mime_type: 'audio/wav',
        audio_size_bytes: 30000000,
      },
    },
  })[0].json;
  assert.strictEqual(big150MbOut.needsFfmpeg, true, `${wfLabel}: >100 MB compressed audio must trigger needsFfmpeg: true`);
  assert.strictEqual(asyncDriveOut.needsFfmpeg, false, `${wfLabel}: 77 MB .m4a (<=100 MB) must skip redundant FFmpeg re-encode`);
  assert.strictEqual(wav30MbOut.needsFfmpeg, true, `${wfLabel}: uncompressed WAV >20 MB must trigger needsFfmpeg: true`);
  assert.strictEqual(small15MbOut.needsFfmpeg, false, `${wfLabel}: <=20 MB audio (15 MB) must bypass FFmpeg`);
  assert.strictEqual(big150MbOut.tgl_rapat_iso, '2026-03-17');

  const ffmpegSepOk = runCodeNode(wf, 'Evaluasi Hasil FFmpeg & Siapkan Binary (Code)', {
    inputJson: {},
    inputBinary: { data: { id: 'fs-bin-147', mimeType: 'audio/mpeg' } },
    nodeMap: { 'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut },
  })[0];
  assert.strictEqual(ffmpegSepOk.json.ffmpegUsed, true, `${wfLabel}: binaryMode separate (.id) must count as valid FFmpeg binary`);

  const ffmpegOk = runCodeNode(wf, 'Evaluasi Hasil FFmpeg & Siapkan Binary (Code)', {
    inputJson: {},
    inputBinary: { data: { data: 'bXAzaGVhZA==', mimeType: 'audio/mpeg' } },
    nodeMap: { 'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut },
  })[0];
  assert.strictEqual(ffmpegOk.json.ffmpegUsed, true);
  assert.strictEqual(ffmpegOk.json.finalMimeType, 'audio/mpeg');
  assert.strictEqual(ffmpegOk.binary.data.data, 'bXAzaGVhZA==');

  const ffmpegFallback = runCodeNode(wf, 'Evaluasi Hasil FFmpeg & Siapkan Binary (Code)', {
    inputJson: { error: { message: 'FFmpeg offline' } },
    nodeMap: { 'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut },
    nodeBinaryMap: { 'Download Audio dari Google Drive': { data: { data: 'origDriveBin', mimeType: 'audio/mp4' } } },
  })[0];
  assert.strictEqual(ffmpegFallback.json.ffmpegUsed, false);
  assert.strictEqual(ffmpegFallback.json.ffmpegFallback, true);
  assert.strictEqual(ffmpegFallback.binary.data.data, 'origDriveBin');

  const mergedUpload = runCodeNode(wf, 'Gabungkan Sesi Upload & Binary (Code)', {
    inputJson: { statusCode: 200, headers: { 'X-Goog-Upload-URL': 'https://upload.gemini/resumable/xyz' } },
    nodeMap: {
      'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut,
      'Evaluasi Hasil FFmpeg & Siapkan Binary (Code)': ffmpegOk.json,
    },
    nodeBinaryMap: {
      'Evaluasi Hasil FFmpeg & Siapkan Binary (Code)': ffmpegOk.binary,
    },
  })[0];
  assert.strictEqual(mergedUpload.json.uploadUrl, 'https://upload.gemini/resumable/xyz');
  assert.strictEqual(mergedUpload.binary.data.data, 'bXAzaGVhZA==');

  const pass2PrepOut = runCodeNode(wf, 'Siapkan Payload Pass 2 Smart Merge (Code)', {
    inputJson: {
      candidates: [{ content: { parts: [{ text: JSON.stringify({ pembicara_terdeteksi: [{ badge: 'Badge 1', nama_kandidat: 'Ketua' }] }) }] } }],
    },
    nodeMap: {
      'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut,
      'Siapkan Payload Gemini FileURI (Code)': { fileName: 'files/gem-147', fileUri: 'https://gemini/gem-147', pollFailedMessage: '' },
    },
  })[0].json;
  assert(pass2PrepOut.geminiPass2RequestBody.contents[0].parts[0].text.includes('Draf awal'), `${wfLabel}: Pass 2 prompt must include Tab 3 draft`);

  const cb147Out = runCodeNode(wf, 'Parse & Siapkan Callback Async (Code)', {
    inputJson: {
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              pengarahan_umum: 'Arahan lengkap.',
              kesimpulan: 'Segera dilaksanakan.',
              pembahasan: [{
                pembicara_nama: 'Pembicara #2 (Belum Teridentifikasi — Bidang Media)',
                pembicara_nip: '9999',
                items: [
                  {
                    uraian: 'Upload putusan tepat waktu',
                    tindak_lanjut: 'Laksanakan sesuai SOP',
                    target_kategori_waktu: 'HARI_RAPAT',
                    target_tanggal_eksplisit: '',
                    penanggung_jawab: 'Panitera Muda',
                    selesai_kategori_waktu: 'HARI_RAPAT',
                    selesai_tanggal_eksplisit: '',
                  },
                  {
                    uraian: 'Siapkan ruang Media Center',
                    tindak_lanjut: 'Koordinasi tim sarpras & IT',
                    target_kategori_waktu: 'JANGKA_PENDEK',
                    target_tanggal_eksplisit: '',
                    penanggung_jawab: 'Sekretaris',
                    selesai_kategori_waktu: 'PROYEK_SARANA',
                    selesai_tanggal_eksplisit: '',
                  },
                ],
              }],
            }),
          }],
        },
      }],
    },
    nodeMap: {
      'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut,
      'Siapkan Payload Pass 2 Smart Merge (Code)': pass2PrepOut,
    },
  })[0].json;
  assert.strictEqual(cb147Out.callbackPayload.data.pembahasan[0].pembicara_nip, '', `${wfLabel}: uncertain speaker must not carry NIP`);
  assert.strictEqual(cb147Out.callbackPayload.data.pembahasan[0].items[0].target, '2026-03-17', `${wfLabel}: HARI_RAPAT must stay on meeting date`);
  assert.strictEqual(cb147Out.callbackPayload.data.pembahasan[0].items[1].target, '2026-03-31', `${wfLabel}: 2026-03-17 + 5 workdays must skip Lebaran 2026 SKB`);
  assert.strictEqual(cb147Out.callbackPayload.data.pembahasan[0].items[1].tanggal_penyelesaian, '2026-04-15', `${wfLabel}: 2026-03-17 + 15 workdays must skip Lebaran & Wafat Yesus Kristus SKB`);

  // Self-Healing Hotfix v3.8.82: Multi-part thinking output + Pass 1/2 mutual recovery
  const thinkingPass2 = runCodeNode(wf, 'Parse & Siapkan Callback Async (Code)', {
    inputJson: {
      candidates: [{
        content: {
          parts: [
            { thought: true, text: 'Menganalisis pembicara rapat...' },
            { text: '{"pengarahan_umum":"Arahan Thinking OK","kesimpulan":"Mantap","pembahasan":[]}' },
          ],
        },
      }],
    },
    nodeMap: {
      'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut,
      'Siapkan Payload Pass 2 Smart Merge (Code)': pass2PrepOut,
    },
  })[0].json;
  assert.strictEqual(thinkingPass2.callbackPayload.status, 'success');
  assert.strictEqual(thinkingPass2.callbackPayload.data.pengarahan_umum, 'Arahan Thinking OK');

  const pass1FailPrep = runCodeNode(wf, 'Siapkan Payload Pass 2 Smart Merge (Code)', {
    inputJson: { error: { message: '503 Service Unavailable' } },
    nodeMap: {
      'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut,
      'Siapkan Payload Gemini FileURI (Code)': {
        fileName: 'files/gem-rec',
        fileUri: 'https://gemini/gem-rec',
        fileMime: 'audio/mpeg',
        pollFailedMessage: '',
      },
    },
  })[0].json;
  assert.strictEqual(pass1FailPrep.pass1FailedMessage, '', `${wfLabel}: Pass 1 failure must allow Pass 2 audio fallback instead of aborting`);
  assert.strictEqual(pass1FailPrep.useAudioFallbackInPass2, true);
  assert.strictEqual(pass1FailPrep.pass2ModelName, 'models/gemini-3.5-flash-lite', `${wfLabel}: Pass 2 must use anti-503 gemini-3.5-flash-lite`);
  assert.strictEqual(
    pass1FailPrep.pass2ModelUrl,
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    `${wfLabel}: Pass 2 failover URL must target gemini-3.5-flash-lite`
  );
  assert.strictEqual(pass1FailPrep.geminiPass2RequestBody.generationConfig.thinkingConfig.thinkingLevel, 'low');
  assert.strictEqual(pass1FailPrep.geminiPass2RequestBody.generationConfig.temperature, undefined);
  assert.strictEqual(pass1FailPrep.geminiPass2RequestBody.contents[0].parts[0].file_data.file_uri, 'https://gemini/gem-rec');

  const pass1OkPrep = runCodeNode(wf, 'Siapkan Payload Pass 2 Smart Merge (Code)', {
    inputJson: {
      candidates: [{ content: { parts: [{ text: JSON.stringify({ pengarahan_umum: 'Dari Pass 1', kesimpulan: 'OK', pembahasan: [] }) }] } }],
    },
    nodeMap: {
      'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut,
      'Siapkan Payload Gemini FileURI (Code)': { fileName: 'files/gem-147', fileUri: 'https://gemini/gem-147', pollFailedMessage: '' },
    },
  })[0].json;
  assert.strictEqual(pass1OkPrep.pass2ModelName, 'models/gemini-3.5-flash-lite', `${wfLabel}: Normal Pass 2 Smart Merge must use gemini-3.5-flash-lite`);
  assert.strictEqual(
    pass1OkPrep.pass2ModelUrl,
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'
  );
  const salvagedPass1Cb = runCodeNode(wf, 'Parse & Siapkan Callback Async (Code)', {
    inputJson: { error: { message: '503 Model Overloaded' } },
    nodeMap: {
      'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut,
      'Siapkan Payload Pass 2 Smart Merge (Code)': pass1OkPrep,
    },
  })[0].json;
  assert.strictEqual(salvagedPass1Cb.callbackPayload.status, 'success', `${wfLabel}: Pass 2 failure must salvage Pass 1 Notula JSON`);
  assert.strictEqual(salvagedPass1Cb.callbackPayload.data.pengarahan_umum, 'Dari Pass 1');

  const sseCb = runCodeNode(wf, 'Parse & Siapkan Callback Async (Code)', {
    inputJson: {
      data: [
        'data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ thought: true, text: 'Berpikir...' }] } }] }),
        'data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"pengarahan_umum":"Dari SSE ' }] } }] }),
        'data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Stream","kesimpulan":"Mantap","pembahasan":[]}' }] } }] }),
        'data: [DONE]'
      ].join('\n'),
    },
    nodeMap: {
      'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut,
      'Siapkan Payload Pass 2 Smart Merge (Code)': pass1OkPrep,
    },
  })[0].json;
  assert.strictEqual(sseCb.callbackPayload.status, 'success', `${wfLabel}: SSE data: stream chunks must parse cleanly`);
  assert.strictEqual(sseCb.callbackPayload.data.pengarahan_umum, 'Dari SSE Stream');

  // Notebook PRO text-only fast sync mode (Tahap 148)
  const notebookSyncOut = runCodeNode(wf, 'Validasi & Siapkan Prompt Notulen (Code)', {
    inputJson: {
      body: {
        secret_key: expectedSecret,
        id_rapat: 'RPT-NB-148',
        agenda: 'Bedah Berkas Perkara Peradilan Agama',
        transcript_text: 'Ketua PTA Bandung: Uji Yuridis, Filosofis, Sosiologis 64 65.',
      },
    },
  })[0].json;
  assert.strictEqual(notebookSyncOut.isAuthorized, true);
  assert.strictEqual(notebookSyncOut.isAsyncDriveAudio, false, `${wfLabel}: Notebook text mode must use sync path`);
  assert(
    notebookSyncOut.cleanPrompt.includes('=== HASIL RINGKASAN / TRANSKRIP RAPAT (MIS. GEMINI NOTEBOOK) ==='),
    `${wfLabel}: Notebook text prompt must label pasted Notebook summary clearly`
  );
  assert(
    notebookSyncOut.fullSystemPrompt.includes('BERSIHKAN SITASI TEMPELAN'),
    `${wfLabel}: System prompt must strip pasted Notebook citation numbers`
  );
  assert(
    notebookSyncOut.fullSystemPrompt.includes('Assalamualaikum, Wr. Wb.') &&
      notebookSyncOut.fullSystemPrompt.includes('Basmalah') &&
      notebookSyncOut.fullSystemPrompt.includes('KELOMPOKKAN 1 objek unik'),
    `${wfLabel}: System prompt must enforce 1-paragraph Pengarahan Umum & 1-object speaker grouping`
  );

  // Tahap 149: Sync & Async normalizers group duplicate speakers & dedupe repeated sentences
  const syncGroupedOut = runCodeNode(wf, 'Parse & Normalisasi JSON Notula (Code)', {
    inputJson: {
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              pengarahan_umum: 'Assalamualaikum, Wr. Wb. Terima kasih hadir. Terima kasih hadir. Marilah baca Basmalah.',
              kesimpulan: 'Segera tindak lanjuti. Segera tindak lanjuti. Pantau harian.',
              pembahasan: [
                { pembicara_nama: 'H. Zulkifli, S.Ag., S.H., M.H. (Ketua)', pembicara_nip: '19700101', items: [{ uraian: 'Poin 1 Ketua', tindak_lanjut: 'TL 1', target_kategori_waktu: 'HARI_RAPAT', penanggung_jawab: 'Ketua', selesai_kategori_waktu: 'HARI_RAPAT' }] },
                { pembicara_nama: 'Ikin, S.Ag., M.E. (Wakil Ketua)', items: [{ uraian: 'Poin 1 Waka', tindak_lanjut: 'TL Waka', target_kategori_waktu: 'JANGKA_PENDEK', penanggung_jawab: 'Wakil Ketua', selesai_kategori_waktu: 'JANGKA_PENDEK' }] },
                { pembicara_nama: 'H. Zulkifli, S.Ag., S.H., M.H.', pembicara_nip: '19700101', items: [{ uraian: 'Poin 1 Ketua', tindak_lanjut: 'TL 1', target_kategori_waktu: 'HARI_RAPAT', penanggung_jawab: 'Ketua', selesai_kategori_waktu: 'HARI_RAPAT' }, { uraian: 'Poin 2 Ketua', tindak_lanjut: 'TL 2', target_kategori_waktu: 'HARI_RAPAT', penanggung_jawab: 'PP', selesai_kategori_waktu: 'HARI_RAPAT' }] },
              ],
            }),
          }],
        },
      }],
    },
    nodeMap: { 'Validasi & Siapkan Prompt Notulen (Code)': notebookSyncOut },
  })[0].json;
  assert.strictEqual(syncGroupedOut.status, 'success');
  assert.strictEqual(syncGroupedOut.data.pembahasan.length, 2, `${wfLabel}: sync normalizer must group fragmented speaker blocks into 2`);
  assert.strictEqual(syncGroupedOut.data.pembahasan[0].items.length, 2, `${wfLabel}: grouped Ketua must have 2 unique items after dedupe`);
  assert.strictEqual(syncGroupedOut.data.kesimpulan, 'Segera tindak lanjuti. Pantau harian.');
  assert.strictEqual(syncGroupedOut.data.pengarahan_umum, 'Assalamualaikum, Wr. Wb. Terima kasih hadir. Marilah baca Basmalah.');

  // Opsi B Pipeline: Sanitization, binary re-attach, 10m split Free-Tier Round-Robin, failover splice & cleanup
  const maliciousCtx = { ...big150MbOut, job_id: '../../etc; rm -rf /', audioFileName: 'Rapat.m4a;evil' };
  const dirSetupOut = runCodeNode(wf, 'Siapkan Direktori Kerja Audio (Code)', {
    inputJson: {},
    inputBinary: { data: { id: 'fs-dl-1', fileName: 'Rapat.m4a', mimeType: 'audio/mp4' } },
    nodeMap: { 'Validasi & Siapkan Prompt Notulen (Code)': maliciousCtx },
  })[0];
  assert(!/[./;\s]/.test(dirSetupOut.json.safeJobId), `${wfLabel}: safeJobId must strip traversal/shell chars`);
  assert.strictEqual(dirSetupOut.json.safeExt, 'm4a');
  assert.strictEqual(dirSetupOut.json.hasBin, true);
  assert(dirSetupOut.json.n8nInputPath.startsWith('/home/node/.n8n-files/'), `${wfLabel}: must stay inside n8n 2.x default ~/.n8n-files sandbox`);
  assert(dirSetupOut.json.ffmpegOutputPattern.startsWith('/audio-tmp/'));

  const reattachOk = runCodeNode(wf, 'Re-Attach Binary Untuk Simpan Disk (Code)', {
    inputJson: { code: 0, stdout: '', stderr: '' },
    nodeMap: { 'Siapkan Direktori Kerja Audio (Code)': dirSetupOut.json },
    nodeBinaryMap: { 'Download Audio dari Google Drive': { data: { id: 'fs-dl-1', mimeType: 'audio/mp4' } } },
  })[0];
  assert.strictEqual(reattachOk.json.diskReady, true);
  assert.strictEqual(reattachOk.binary.data.id, 'fs-dl-1');

  const reattachSshFail = runCodeNode(wf, 'Re-Attach Binary Untuk Simpan Disk (Code)', {
    inputJson: { error: { message: 'SSH offline' } },
    nodeMap: { 'Siapkan Direktori Kerja Audio (Code)': dirSetupOut.json },
    nodeBinaryMap: { 'Download Audio dari Google Drive': { data: { id: 'fs-dl-1', mimeType: 'audio/mp4' } } },
  })[0];
  assert.strictEqual(reattachSshFail.json.diskReady, false);

  // Zero-chunk fallback must recover Drive binary and keep chunksAvailable: false
  const zeroChunkFallback = await runCodeNodeAsync(wf, 'Siapkan Payload Klip Round-Robin (Code)', {
    inputAll: [{ json: {} }],
    nodeMap: {
      'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut,
      'Siapkan Direktori Kerja Audio (Code)': dirSetupOut.json,
    },
    nodeBinaryMap: { 'Download Audio dari Google Drive': { data: { id: 'orig-drv', mimeType: 'audio/mp4' } } },
  });
  assert.strictEqual(zeroChunkFallback[0].json.chunksAvailable, false);
  assert.strictEqual(zeroChunkFallback[0].binary.data.id, 'orig-drv');

  // Out-of-order 4 binaryMode:separate chunks resolved via getBinaryDataBuffer -> sorted & 10m Free-Tier Round-Robin assigned
  const unsortedChunks = [
    { json: {}, binary: { data: { id: 'bin-2', fileName: 'part_002.mp3', mimeType: 'audio/mpeg', _buffer: Buffer.from('SEG2') } } },
    { json: {}, binary: { data: { id: 'bin-0', fileName: 'part_000.mp3', mimeType: 'audio/mpeg', _buffer: Buffer.from('SEG0') } } },
    { json: {}, binary: { data: { id: 'bin-3', fileName: 'part_003.mp3', mimeType: 'audio/mpeg', _buffer: Buffer.from('SEG3') } } },
    { json: {}, binary: { data: { id: 'bin-1', fileName: 'part_001.mp3', mimeType: 'audio/mpeg', _buffer: Buffer.from('SEG1') } } },
  ];
  const clipPayloads = await runCodeNodeAsync(wf, 'Siapkan Payload Klip Round-Robin (Code)', {
    inputAll: unsortedChunks,
    nodeMap: {
      'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut,
      'Siapkan Direktori Kerja Audio (Code)': dirSetupOut.json,
    },
  });
  assert.strictEqual(clipPayloads.length, 4, `${wfLabel}: expected 4 chunk payloads`);
  assert.deepStrictEqual(
    Array.from(clipPayloads, (c) => c.json.fileName),
    ['part_000.mp3', 'part_001.mp3', 'part_002.mp3', 'part_003.mp3'],
    `${wfLabel}: chunks must be sorted chronologically`
  );
  assert(clipPayloads[1].json.timeWindowLabel.includes('00:10–00:20'), `${wfLabel}: chunks must reflect 10-minute step windows`);
  assert.strictEqual(clipPayloads[0].json.primaryModelName, 'models/gemini-3.5-flash-lite');
  assert.strictEqual(clipPayloads[1].json.primaryModelName, 'models/gemini-3.5-flash-lite');
  assert.strictEqual(clipPayloads[2].json.primaryModelName, 'models/gemini-3.5-flash-lite');
  assert.strictEqual(clipPayloads[3].json.primaryModelName, 'models/gemini-3.5-flash-lite');
  assert.strictEqual(clipPayloads[0].json.failoverModelName, 'models/gemini-3.8-flash');
  assert.strictEqual(clipPayloads[1].json.failoverModelName, 'models/gemini-3.8-flash');
  assert.strictEqual(
    Buffer.from(clipPayloads[1].json.chunkGeminiRequestBody.contents[0].parts[0].inline_data.data, 'base64').toString('utf8'),
    'SEG1',
    `${wfLabel}: getBinaryDataBuffer index must map to unsorted origIdx before sorting`
  );
  assert.strictEqual(clipPayloads[0].json.chunkGeminiRequestBody.generationConfig.thinkingConfig.thinkingLevel, 'low');
  assert.strictEqual(clipPayloads[0].json.chunkGeminiRequestBody.generationConfig.maxOutputTokens, 32768);
  assert.strictEqual(clipPayloads[0].json.chunkGeminiRequestBody.generationConfig.temperature, undefined);

  // Evaluate 4 clips: Case A (all succeed, strictNodes: true without failover nodes)
  const makeGeminiOk = (speakerName, uraianText) => ({
    json: {
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              pengarahan_umum: 'Arahan rapat',
              kesimpulan: 'Laksanakan',
              transkrip_ringkas: speakerName + ' berbicara.',
              pembahasan: [{ pembicara_nama: speakerName, items: [{ uraian: uraianText, tindak_lanjut: 'Tindak', target_kategori_waktu: 'JANGKA_PENDEK', penanggung_jawab: 'Panitera', selesai_kategori_waktu: 'JANGKA_PENDEK' }] }],
            }),
          }],
        },
      }],
    },
  });

  const evalAllOk = runCodeNode(wf, 'Evaluasi Hasil Klip & Cek Failover (Code)', {
    inputAll: [
      makeGeminiOk('Pembicara A', 'Bahasan 1'),
      makeGeminiOk('Pembicara B', 'Bahasan 2'),
      makeGeminiOk('Pembicara C', 'Bahasan 3'),
      makeGeminiOk('Pembicara D', 'Bahasan 4'),
    ],
    nodeAllMap: { 'Siapkan Payload Klip Round-Robin (Code)': clipPayloads },
  })[0].json;
  assert.strictEqual(evalAllOk.hasFailedClips, false);
  const mergedAllOk = runCodeNode(wf, 'Gabungkan Semua Klip Untuk Pass 2 (Code)', {
    inputAll: [{ json: evalAllOk }],
    nodeMap: { 'Evaluasi Hasil Klip & Cek Failover (Code)': evalAllOk },
    strictNodes: true,
  })[0].json;
  assert.strictEqual(mergedAllOk.fromChunkPipeline, true);
  assert.strictEqual(mergedAllOk.chunkSalvagedObj.pembahasan.length, 4, `${wfLabel}: must preserve all 4 speakers across chunks`);
  assert.strictEqual(mergedAllOk.chunkSoftError, '');

  // Evaluate 4 clips: Case B (Clip #1 fails 503 on 3.8-flash -> Failover on 3.5-flash-lite recovers chronologically!)
  const evalWithFail = runCodeNode(wf, 'Evaluasi Hasil Klip & Cek Failover (Code)', {
    inputAll: [
      makeGeminiOk('Pembicara A', 'Bahasan 1'),
      { json: { error: { message: '503 High Demand' } } },
      makeGeminiOk('Pembicara C', 'Bahasan 3'),
      makeGeminiOk('Pembicara D', 'Bahasan 4'),
    ],
    nodeAllMap: { 'Siapkan Payload Klip Round-Robin (Code)': clipPayloads },
  })[0].json;
  assert.strictEqual(evalWithFail.hasFailedClips, true);
  assert.strictEqual(evalWithFail.failedClips.length, 1);

  const splitFailItems = runCodeNode(wf, 'Pecah Klip Gagal Untuk Failover (Code)', {
    inputJson: evalWithFail,
  });
  assert.strictEqual(splitFailItems.length, 1);
  assert.strictEqual(splitFailItems[0].json.failoverModelName, 'models/gemini-3.8-flash');

  const mergedRecovered = runCodeNode(wf, 'Gabungkan Semua Klip Untuk Pass 2 (Code)', {
    inputAll: [makeGeminiOk('Pembicara B Pulih', 'Bahasan 2 Pulih')],
    nodeMap: { 'Evaluasi Hasil Klip & Cek Failover (Code)': evalWithFail },
    nodeAllMap: { 'Pecah Klip Gagal Untuk Failover (Code)': splitFailItems },
    strictNodes: true,
  })[0].json;
  assert.strictEqual(mergedRecovered.chunkStats.okCount, 4);
  assert.deepStrictEqual(
    Array.from(mergedRecovered.chunkSalvagedObj.pembahasan, (p) => p.pembicara_nama),
    ['Pembicara A', 'Pembicara B Pulih', 'Pembicara C', 'Pembicara D'],
    `${wfLabel}: failover clip must splice back in strict chronological order`
  );

  // Pass 2 Smart Merge directly from Opsi B chunk pipeline (strictNodes: true, no Files API nodes executed!)
  const pass2FromChunks = runCodeNode(wf, 'Siapkan Payload Pass 2 Smart Merge (Code)', {
    inputJson: mergedRecovered,
    nodeMap: { 'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut },
    strictNodes: true,
  })[0].json;
  assert.strictEqual(pass2FromChunks.fromChunkPipeline, true);
  assert.strictEqual(pass2FromChunks.useAudioFallbackInPass2, false);
  assert.strictEqual(pass2FromChunks.pass2ModelName, 'models/gemini-3.5-flash-lite');
  assert(pass2FromChunks.geminiPass2RequestBody.contents[0].parts[0].text.includes('SEGMEN 2/4'));
  assert.strictEqual(pass2FromChunks.geminiPass2RequestBody.generationConfig.thinkingConfig.thinkingLevel, 'low');
  assert(
    pass2FromChunks.geminiPass2RequestBody.system_instruction.parts[0].text.includes('TEPAT 1 objek pembicara unik') &&
      pass2FromChunks.geminiPass2RequestBody.system_instruction.parts[0].text.includes('Assalamualaikum, Wr. Wb.'),
    `${wfLabel}: Pass 2 system prompt must enforce 1-object speaker grouping & natural 1-paragraph opening`
  );

  const asyncGroupedCb = runCodeNode(wf, 'Parse & Siapkan Callback Async (Code)', {
    inputJson: {
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              pengarahan_umum: 'Assalamualaikum, Wr. Wb. Mari tingkatkan kinerja.\nMari tingkatkan kinerja.\nDengan bacaan Basmalah.',
              kesimpulan: 'Input saksi wajib. Input saksi wajib.',
              pembahasan: [
                { pembicara_nama: 'Ketua PA (Ketua)', pembicara_nip: '1970', items: [{ uraian: 'A1', tindak_lanjut: 'B1', target_kategori_waktu: 'HARI_RAPAT', penanggung_jawab: 'Ketua', selesai_kategori_waktu: 'HARI_RAPAT' }] },
                { pembicara_nama: 'Panitera PA', items: [{ uraian: 'P1', tindak_lanjut: 'TP1', target_kategori_waktu: 'HARI_RAPAT', penanggung_jawab: 'Panitera', selesai_kategori_waktu: 'HARI_RAPAT' }] },
                { pembicara_nama: 'Ketua PA', pembicara_nip: '1970', items: [{ uraian: 'A2', tindak_lanjut: 'B2', target_kategori_waktu: 'HARI_RAPAT', penanggung_jawab: 'PP', selesai_kategori_waktu: 'HARI_RAPAT' }] },
              ],
            }),
          }],
        },
      }],
    },
    nodeMap: {
      'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut,
      'Siapkan Payload Pass 2 Smart Merge (Code)': pass2FromChunks,
    },
  })[0].json;
  assert.strictEqual(asyncGroupedCb.callbackPayload.data.pembahasan.length, 2, `${wfLabel}: async normalizer must group same speaker into 1 card`);
  assert.strictEqual(asyncGroupedCb.callbackPayload.data.pembahasan[0].items.length, 2, `${wfLabel}: async grouped Ketua must hold 2 merged items`);
  assert.strictEqual(asyncGroupedCb.callbackPayload.data.kesimpulan, 'Input saksi wajib.');
  assert.strictEqual(asyncGroupedCb.callbackPayload.data.pengarahan_umum, 'Assalamualaikum, Wr. Wb. Mari tingkatkan kinerja. Dengan bacaan Basmalah.');

  // Cleanup node safety with strictNodes: true across both paths
  const cleanupDiskOnly = runCodeNode(wf, 'Cek Kebutuhan Cleanup (Code)', {
    inputJson: {},
    nodeMap: {
      'Siapkan Direktori Kerja Audio (Code)': dirSetupOut.json,
      'Re-Attach Binary Untuk Simpan Disk (Code)': { sshOk: true },
    },
    strictNodes: true,
  })[0].json;
  assert.strictEqual(cleanupDiskOnly.hasTempDisk, true);
  assert.strictEqual(cleanupDiskOnly.hasGeminiFile, false);

  const cleanupFilesFallback = runCodeNode(wf, 'Cek Kebutuhan Cleanup (Code)', {
    inputJson: {},
    nodeMap: {
      'Cek Upload & Siapkan Gemini FileURI (Code)': { fileName: 'files/gem-clean-1' },
    },
    strictNodes: true,
  })[0].json;
  assert.strictEqual(cleanupFilesFallback.hasTempDisk, false);
  assert.strictEqual(cleanupFilesFallback.hasGeminiFile, true);
  assert.strictEqual(cleanupFilesFallback.geminiFileName, 'files/gem-clean-1');

  // Drive download stream abort short-circuit (Tahap 147D)
  const dlAbortDirOut = runCodeNode(wf, 'Siapkan Direktori Kerja Audio (Code)', {
    inputJson: { error: { message: 'stream has been aborted' } },
    nodeMap: { 'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut },
  })[0].json;
  assert.strictEqual(dlAbortDirOut.hasBin, false, `${wfLabel}: Drive error must produce hasBin: false`);
  assert(
    dlAbortDirOut.errorMessage.includes('stream has been aborted'),
    `${wfLabel}: Drive error must propagate errorMessage for short-circuit callback`
  );

  const dlAbortCbOut = runCodeNode(wf, 'Siapkan Callback Error Upload (Code)', {
    inputJson: dlAbortDirOut,
    nodeMap: { 'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut },
    strictNodes: true,
  })[0].json;
  assert.strictEqual(dlAbortCbOut.callbackPayload.status, 'error');
  assert(dlAbortCbOut.callbackPayload.message.includes('stream has been aborted'));

  const cleanupAfterAbort = runCodeNode(wf, 'Cek Kebutuhan Cleanup (Code)', {
    inputJson: {},
    nodeMap: { 'Siapkan Direktori Kerja Audio (Code)': dlAbortDirOut },
    strictNodes: true,
  })[0].json;
  assert.strictEqual(cleanupAfterAbort.hasTempDisk, false, `${wfLabel}: short-circuited Drive abort must skip SSH disk cleanup`);
  assert.strictEqual(cleanupAfterAbort.hasGeminiFile, false, `${wfLabel}: short-circuited Drive abort must have no Gemini file to delete`);

  // Tahap 150: Pass 1 clip prompt carries natural 1-paragraph opening guide & Async normalizer synthesizes contextual opening if empty
  assert(
    clipPayloads[0].json.chunkGeminiRequestBody.system_instruction.parts[0].text.includes('Assalamualaikum, Wr. Wb.') &&
      clipPayloads[0].json.chunkGeminiRequestBody.system_instruction.parts[0].text.includes('Basmalah'),
    `${wfLabel}: Pass 1 clip prompt must carry natural 1-paragraph opening guidance`
  );
  const emptyPengarahanCb = runCodeNode(wf, 'Parse & Siapkan Callback Async (Code)', {
    inputJson: {
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              pengarahan_umum: '',
              kesimpulan: 'Siap dilaksanakan.',
              pembahasan: [{ pembicara_nama: 'Panitera', items: [{ uraian: 'Upload putusan SIPP tepat waktu.', tindak_lanjut: 'Pantau harian', target_kategori_waktu: 'HARI_RAPAT', penanggung_jawab: 'PP', selesai_kategori_waktu: 'HARI_RAPAT' }] }],
            }),
          }],
        },
      }],
    },
    nodeMap: {
      'Validasi & Siapkan Prompt Notulen (Code)': big150MbOut,
      'Siapkan Payload Pass 2 Smart Merge (Code)': pass2FromChunks,
    },
  })[0].json;
  assert(
    emptyPengarahanCb.callbackPayload.data.pengarahan_umum.includes('Assalamualaikum, Wr. Wb.') &&
      emptyPengarahanCb.callbackPayload.data.pengarahan_umum.includes('Basmalah') &&
      emptyPengarahanCb.callbackPayload.data.pengarahan_umum.includes('Upload putusan SIPP tepat waktu'),
    `${wfLabel}: Empty pengarahan_umum must synthesize natural 1-paragraph contextual opening`
  );
}

// =========================================================================
// 4. Validate Tahap 171 Fix: MYSIMS ST Terpadu Anti-Hijack & ket='Biasa'
// =========================================================================
function buildMockMysimsListHtml(rows) {
  return '<table><tbody>' + rows.map((r) =>
    `<tr><td>${r.agenda}/${r.kodeSeg}</td><td>${r.uraian}</td><td>${r.dari}</td><td>${r.nomorSurat}</td><td><a href="/mysim/index.php/admin/surat_keluar/edt/${r.idp}">Edit</a></td></tr>`
  ).join('') + '</tbody></table>';
}

function buildMockMysimsEditHtml(row) {
  return `<form action="/mysim/index.php/admin/surat_keluar/act_edt" method="post" enctype="multipart/form-data">
    <input type="hidden" name="idp" value="${row.idp}" />
    <input type="text" name="no_agenda" value="${row.agenda}" />
    <input type="text" name="dari" value="${row.dari}" />
    <input type="text" name="no_surat" value="${row.nomorSurat}" />
    <textarea name="uraian">${row.uraian}</textarea>
    <input type="text" name="kode" value="${row.kodeOnly}" />
    <input type="text" name="tgl_surat" value="${row.tglSurat}" />
    <select name="sifat"><option value="Biasa">Biasa</option></select>
    <input type="text" name="ket" value="Biasa" />
    <input type="file" name="file_surat" />
  </form>`;
}

function parseFormBody(bodyStr) {
  const out = {};
  for (const pair of String(bodyStr || '').split('&')) {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      out[decodeURIComponent(pair.slice(0, idx))] = decodeURIComponent(pair.slice(idx + 1));
    }
  }
  return out;
}

async function runMysimsStSuite(wf, wfLabel) {
  const stNode = wf.nodes.find((n) => n.name === 'Mesin Otomasi ST Terpadu');
  assert(stNode && stNode.type === 'n8n-nodes-base.code', `${wfLabel}: missing Mesin Otomasi ST Terpadu`);
  const code = stNode.parameters.jsCode;
  new vm.Script(`(async function(){\n${code}\n})()`, { filename: `${wfLabel}:Mesin Otomasi ST Terpadu` });
  assert(code.includes("ket: 'Biasa'") && code.includes("ket: sc.ket || 'Biasa'"), `${wfLabel}: ST Terpadu must set ket='Biasa'`);
  assert(code.includes('maxAgendaBefore === 0 && rows.length > 0'), `${wfLabel}: ST Terpadu must guard rows[0] fallback with maxAgendaBefore === 0`);

  const baseRow1133 = {
    idp: '1133',
    agenda: 1133,
    kodeSeg: 'OT.01.1',
    kodeOnly: 'OT.01.1',
    nomorSurat: '1133/KPA.W10-A2/OT.01.1/XI/2026',
    dari: 'H. Zulkifli, S.Ag., S.H., M.H. (Ketua) dkk (10 Pihak)',
    uraian: 'Undangan Rapat Monitoring dan Evaluasi Panggilan Tercatat PT. POS Indonesia',
    tglSurat: '2026-11-27',
  };

  // Simulation 1: Task 1 ST fails (HTTP 500), Task 2 PLH inserts row 1134 -> MUST NOT hijack Row 1133!
  {
    let tableRows = [baseRow1133];
    const addSubmissions = [];
    let callbackBody = null;
    const editedIds = [];

    const webhookPayload = {
      body: {
        event: 'ST_TERPADU',
        id_st: 'ST_1796013726805233',
        callback_url: 'https://script.google.com/macros/s/MOCK/exec',
        secret_key: 'MOCK_SECRET',
        tasks: [
          {
            tipe: 'ST',
            jabatan_penandatangan: 'Ketua',
            kode_klasifikasi: 'ST. HM3.1.1',
            kepada: 'Agus Salim, S.Ag., dkk.',
            uraian: 'Surat Tugas Mengikuti Kegiatan Bimbingan Teknis Panjang '.repeat(5),
            tgl_surat: '2026-11-30',
          },
          {
            tipe: 'PLH',
            jabatan_penandatangan: 'Ketua',
            kode_klasifikasi: 'KP7.4',
            kepada: 'Ahmad Sudianto, S.H.',
            uraian: 'Surat Perintah Pelaksana Harian (Plh) Sekretaris a.n. Ahmad Sudianto, S.H.',
            nip_pejabat_asal: '197901012003011008',
            plh_nip: '198501012009041002',
            plh_nama: 'Ahmad Sudianto, S.H.',
            tgl_surat: '2026-11-30',
          },
        ],
      },
    };

    const out1 = await runCodeNodeAsync(wf, 'Mesin Otomasi ST Terpadu', {
      nodeMap: { 'Webhook Trigger': webhookPayload },
      setTimeout: (fn) => { fn(); return 0; },
      prepareBinaryData: async (buf, fileName, mimeType) => ({ fileName, mimeType, length: buf.length }),
      httpRequest: async (req) => {
        const u = String(req.url || '');
        if (u.endsWith('/do_login')) {
          return { statusCode: 302, headers: { 'set-cookie': ['ci_session=mock123; path=/'] }, body: '' };
        }
        if (u.endsWith('/surat_keluar/act_add')) {
          const parsed = parseFormBody(req.body);
          addSubmissions.push(parsed);
          if (String(parsed.no_surat || '').includes('/ST.')) {
            return { statusCode: 500, headers: {}, body: 'Database Error' };
          }
          tableRows = [
            {
              idp: '1134',
              agenda: 1134,
              kodeSeg: 'KP7.4',
              kodeOnly: 'KP7.4',
              nomorSurat: '1134/KPA.W10-A2/KP7.4/XI/2026',
              dari: parsed.dari,
              uraian: parsed.uraian,
              tglSurat: parsed.tgl_surat,
            },
            baseRow1133,
          ];
          return { statusCode: 302, headers: {}, body: '' };
        }
        if (/\/surat_keluar\/edt\/(\d+)$/.test(u)) {
          const idp = RegExp.$1;
          editedIds.push(idp);
          const row = tableRows.find((r) => r.idp === idp);
          return { statusCode: 200, headers: {}, body: buildMockMysimsEditHtml(row) };
        }
        if (u.endsWith('/surat_keluar')) {
          return { statusCode: 200, headers: {}, body: buildMockMysimsListHtml(tableRows) };
        }
        if (u.includes('script.google.com')) {
          callbackBody = JSON.parse(req.body);
          return {
            statusCode: 200,
            headers: {},
            body: JSON.stringify({
              status: 'success',
              pdf_st: { pdf_base64: Buffer.from('FAKE_PDF_ST_BYTES_123456789012345678901234567890123456').toString('base64'), pdf_filename: 'ST_agus.pdf' },
              pdf_plh_list: [{ plh_nip: '198501012009041002', pdf_base64: Buffer.from('FAKE_PDF_PLH_BYTES_12345678901234567890123456789012345').toString('base64'), pdf_filename: 'PLH_ahmad.pdf' }],
            }),
          };
        }
        throw new Error('Unexpected HTTP request: ' + u);
      },
    });

    assert(addSubmissions.length >= 2, `${wfLabel}: must submit ST and PLH`);
    for (const sub of addSubmissions) {
      assert.strictEqual(sub.ket, 'Biasa', `${wfLabel}: every act_add must set ket='Biasa'`);
    }
    assert.strictEqual(addSubmissions[0].kode, 'HM3.1.1', `${wfLabel}: ST kode must sanitize leading ST.`);
    assert.strictEqual(callbackBody.nomor_st, '', `${wfLabel}: failed ST act_add must NEVER hijack Row 1133 number`);
    assert.strictEqual(callbackBody.nomor_plh, '1134/KPA.W10-A2/KP7.4/XI/2026');
    assert(!editedIds.includes('1133'), `${wfLabel}: Row 1133 (H. Zulkifli) must NEVER be scraped/edited on ST failure`);
    assert.strictEqual(out1.length, 1, `${wfLabel}: only successful PLH item should be emitted`);
    assert.strictEqual(out1[0].json.tipe, 'PLH');
    assert.strictEqual(out1[0].json.idp, '1134');
    assert.strictEqual(out1[0].json.formFields.ket, 'Biasa');
  }

  // Simulation 2: Happy Path ST + PLH -> Row 1134 (Agus Salim) & Row 1135 (Ahmad Sudianto), Row 1133 untouched
  {
    let tableRows = [baseRow1133];
    let callbackBody = null;
    let nextId = 1134;

    const webhookPayload = {
      body: {
        event: 'ST_TERPADU',
        id_st: 'ST_HAPPY_2',
        callback_url: 'https://script.google.com/macros/s/MOCK/exec',
        secret_key: 'MOCK_SECRET',
        tasks: [
          {
            tipe: 'ST',
            jabatan_penandatangan: 'Ketua',
            kode_klasifikasi: 'HM3.1.1',
            kepada: 'Agus Salim, S.Ag.',
            uraian: 'Surat Tugas Monitoring',
            tgl_surat: '2026-11-30',
          },
          {
            tipe: 'PLH',
            jabatan_penandatangan: 'Ketua',
            kode_klasifikasi: 'KP7.4',
            kepada: 'Ahmad Sudianto, S.H.',
            uraian: 'Surat Perintah Plh Sekretaris a.n. Ahmad Sudianto, S.H.',
            nip_pejabat_asal: '197901012003011008',
            plh_nip: '198501012009041002',
            plh_nama: 'Ahmad Sudianto, S.H.',
            tgl_surat: '2026-11-30',
          },
        ],
      },
    };

    const out2 = await runCodeNodeAsync(wf, 'Mesin Otomasi ST Terpadu', {
      nodeMap: { 'Webhook Trigger': webhookPayload },
      setTimeout: (fn) => { fn(); return 0; },
      prepareBinaryData: async (buf, fileName, mimeType) => ({ fileName, mimeType, length: buf.length }),
      httpRequest: async (req) => {
        const u = String(req.url || '');
        if (u.endsWith('/do_login')) {
          return { statusCode: 302, headers: { 'set-cookie': ['ci_session=mock123; path=/'] }, body: '' };
        }
        if (u.endsWith('/surat_keluar/act_add')) {
          const parsed = parseFormBody(req.body);
          const idNum = nextId++;
          const isSt = String(parsed.no_surat || '').includes('/ST.');
          tableRows = [
            {
              idp: String(idNum),
              agenda: idNum,
              kodeSeg: isSt ? 'ST.HM3.1.1' : 'KP7.4',
              kodeOnly: parsed.kode,
              nomorSurat: `${idNum}/KPA.W10-A2/${isSt ? 'ST.HM3.1.1' : 'KP7.4'}/XI/2026`,
              dari: parsed.dari,
              uraian: parsed.uraian,
              tglSurat: parsed.tgl_surat,
            },
            ...tableRows,
          ];
          return { statusCode: 302, headers: {}, body: '' };
        }
        if (/\/surat_keluar\/edt\/(\d+)$/.test(u)) {
          const idp = RegExp.$1;
          const row = tableRows.find((r) => r.idp === idp);
          return { statusCode: 200, headers: {}, body: buildMockMysimsEditHtml(row) };
        }
        if (u.endsWith('/surat_keluar')) {
          return { statusCode: 200, headers: {}, body: buildMockMysimsListHtml(tableRows) };
        }
        if (u.includes('script.google.com')) {
          callbackBody = JSON.parse(req.body);
          return {
            statusCode: 200,
            headers: {},
            body: JSON.stringify({
              status: 'success',
              pdf_st: { pdf_base64: Buffer.from('FAKE_PDF_ST_BYTES_123456789012345678901234567890123456').toString('base64'), pdf_filename: 'ST_agus.pdf' },
              pdf_plh_list: [{ plh_nip: '198501012009041002', pdf_base64: Buffer.from('FAKE_PDF_PLH_BYTES_12345678901234567890123456789012345').toString('base64'), pdf_filename: 'PLH_ahmad.pdf' }],
            }),
          };
        }
        throw new Error('Unexpected HTTP request: ' + u);
      },
    });

    assert.strictEqual(out2.length, 2);
    assert.strictEqual(out2[0].json.idp, '1134');
    assert.strictEqual(out2[0].json.formFields.dari, 'Agus Salim, S.Ag.');
    assert.strictEqual(out2[0].json.formFields.ket, 'Biasa');
    assert.strictEqual(out2[1].json.idp, '1135');
    assert.strictEqual(out2[1].json.formFields.dari, 'Ahmad Sudianto, S.H.');
    assert.strictEqual(callbackBody.nomor_st, '1134/KPA.W10-A2/ST.HM3.1.1/XI/2026');
    assert.strictEqual(callbackBody.nomor_plh, '1135/KPA.W10-A2/KP7.4/XI/2026');
  }
}

// =========================================================================
// 5. Validate Tahap 181: MYSIMS SK Surat Keluar, 2027 Dynamic Year & force_pdf_only
// =========================================================================
async function runMysimsSkSuite(wf, wfLabel) {
  const swNode = wf.nodes.find((n) => n.id === 'switch-router');
  assert(swNode, `${wfLabel}: missing switch-router`);
  const rules = swNode.parameters.rules.values.map((r) => r.conditions.conditions[0].rightValue);
  assert.strictEqual(rules[3], 'SK_SURAT_KELUAR', `${wfLabel}: SK_SURAT_KELUAR rule must sit at Switch index 3`);

  const swConns = wf.connections['Router Event Surat Keluar'].main;
  assert.strictEqual(swConns.length, 5, `${wfLabel}: Switch router must have 5 outputs (4 explicit + 1 Cuti fallback)`);
  assert.strictEqual(swConns[3][0].node, 'Mesin Otomasi SK MYSIMS', `${wfLabel}: index 3 must route to Mesin Otomasi SK MYSIMS`);
  assert.strictEqual(swConns[4][0].node, 'Mesin Otomasi MYSIMS & Callback', `${wfLabel}: Cuti fallback must stay intact at index 4`);

  // Verify ZERO hardcoded '2026' on &ta= across ALL 5 MYSIMS engines
  for (const engineId of ['code-engine-st-terpadu', 'code-engine-mysims', 'code-engine-kgb-mysims', 'code-engine-rapat-mysims', 'code-engine-sk-mysims']) {
    const node = wf.nodes.find((n) => n.id === engineId);
    assert(node && node.parameters && node.parameters.jsCode, `${wfLabel}: missing engine ${engineId}`);
    assert(!node.parameters.jsCode.includes("encodeURIComponent('2026')"), `${wfLabel}: ${engineId} must NOT hardcode ta='2026'`);
    assert(node.parameters.jsCode.includes('encodeURIComponent(targetTa)'), `${wfLabel}: ${engineId} must use dynamic targetTa`);
  }

  const skNode = wf.nodes.find((n) => n.id === 'code-engine-sk-mysims');
  new vm.Script(`(async function(){\n${skNode.parameters.jsCode}\n})()`, { filename: `${wfLabel}:Mesin Otomasi SK MYSIMS` });

  // Case A: Normal SK creation in 2027 by Sekretaris with kode HM3.1.1 -> SK.HM3.1.1 & ta=2027
  {
    const baseRowOld = {
      idp: '10',
      agenda: 10,
      kodeSeg: 'OT.01',
      kodeOnly: 'OT.01',
      nomorSurat: '10/KPA.W10-A2/OT.01/I/2027',
      dari: 'Pihak Lama',
      uraian: 'Surat Lama',
      tglSurat: '2027-01-02',
    };
    let rows = [baseRowOld];
    let capturedLoginBody = '';
    let capturedAddBody = '';
    let callbackPayload = null;

    const outNormal = await runCodeNodeAsync(wf, 'Mesin Otomasi SK MYSIMS', {
      nodeMap: {
        'Webhook Trigger': {
          body: {
            event: 'SK_SURAT_KELUAR',
            id_sk: 'SK-2027-1001',
            judul_sk: 'TIM PENGELOLA WEBSITE PA INDRAMAYU',
            tanggal_surat: '2027-01-02',
            force_pdf_only: false,
            callback_url: 'https://script.google.com/macros/s/MOCK/exec',
            secret_key: 'MOCK_SECRET',
            task: {
              tipe: 'SK',
              jabatan_penandatangan: 'Sekretaris',
              satker_kode: 'SEK.PA.W10-A2',
              kode_klasifikasi: 'HM3.1.1',
              kepada: 'Pegawai PA Indramayu',
              uraian: 'SK TIM PENGELOLA WEBSITE PA INDRAMAYU',
              tgl_surat: '2027-01-02',
            },
          },
        },
      },
      prepareBinaryData: async (buf, fileName, mimeType) => ({ fileName, mimeType, length: buf.length }),
      httpRequest: async (req) => {
        const u = String(req.url || '');
        if (u.endsWith('/do_login')) {
          capturedLoginBody = String(req.body || '');
          return { statusCode: 302, headers: { 'set-cookie': ['ci_session=sk2027; path=/'] }, body: '' };
        }
        if (u.endsWith('/surat_keluar/act_add')) {
          capturedAddBody = String(req.body || '');
          const parsed = parseFormBody(capturedAddBody);
          rows = [
            {
              idp: '20271',
              agenda: 11,
              kodeSeg: 'SK.' + parsed.kode,
              kodeOnly: parsed.kode,
              nomorSurat: '011/SEK.PA.W10-A2/SK.' + parsed.kode + '/I/2027',
              dari: parsed.dari,
              uraian: parsed.uraian,
              tglSurat: parsed.tgl_surat,
            },
            ...rows,
          ];
          return { statusCode: 302, headers: {}, body: '' };
        }
        if (/\/surat_keluar\/edt\/(\d+)$/.test(u)) {
          const idp = RegExp.$1;
          const r = rows.find((x) => x.idp === idp);
          return { statusCode: 200, headers: {}, body: buildMockMysimsEditHtml(r) };
        }
        if (u.endsWith('/surat_keluar')) {
          return { statusCode: 200, headers: {}, body: buildMockMysimsListHtml(rows) };
        }
        if (u.includes('script.google.com')) {
          callbackPayload = JSON.parse(req.body);
          return {
            statusCode: 200,
            headers: {},
            body: JSON.stringify({
              status: 'success',
              firestore_synced: true,
              pdf_sk: {
                pdf_base64: Buffer.from('FAKE_SK_PDF_2027_BYTES_0123456789012345678901234567890123456789').toString('base64'),
                pdf_filename: 'SK_Tim_Website_011.pdf',
              },
            }),
          };
        }
        throw new Error('Unexpected SK HTTP URL: ' + u);
      },
    });

    assert(capturedLoginBody.includes('ta=2027'), `${wfLabel}: SK 2027 login must pass dynamic ta=2027`);
    const addParsed = parseFormBody(capturedAddBody);
    assert.strictEqual(addParsed.no_surat, 'SEK.PA.W10-A2/SK.', `${wfLabel}: must submit Sekretaris /SK. prefix`);
    assert.strictEqual(addParsed.kode, 'HM3.1.1');
    assert.strictEqual(addParsed.ket, 'Biasa');
    assert.strictEqual(callbackPayload.action, 'updateNomorSuratSk');
    assert.strictEqual(callbackPayload.idp, '20271');
    assert.strictEqual(outNormal.length, 1);
    assert.strictEqual(outNormal[0].json.idp, '20271');
    assert.strictEqual(outNormal[0].json.pdf_filename, 'SK_Tim_Website_011.pdf');
    assert(outNormal[0].binary && outNormal[0].binary.file_surat, `${wfLabel}: must emit file_surat binary`);
  }

  // Case B: force_pdf_only=true with existing_idp must SKIP act_add completely
  {
    let actAddCalled = false;
    const existingRow = {
      idp: '9981',
      agenda: 1,
      kodeSeg: 'SK.HM3.1.1',
      kodeOnly: 'HM3.1.1',
      nomorSurat: '001/KPA.W10-A2/SK.HM3.1.1/I/2027',
      dari: 'Pegawai PA Indramayu',
      uraian: 'SK TIM PENGAWAS',
      tglSurat: '2027-01-02',
    };
    const outPdfOnly = await runCodeNodeAsync(wf, 'Mesin Otomasi SK MYSIMS', {
      nodeMap: {
        'Webhook Trigger': {
          body: {
            event: 'SK_SURAT_KELUAR',
            id_sk: 'SK-2027-0001',
            judul_sk: 'TIM PENGAWAS',
            no_sk: '001/KPA.W10-A2/SK.HM3.1.1/I/2027',
            tanggal_surat: '2027-01-02',
            force_pdf_only: true,
            existing_idp: '9981',
            callback_url: 'https://script.google.com/macros/s/MOCK/exec',
            secret_key: 'MOCK_SECRET',
            task: {
              tipe: 'SK',
              jabatan_penandatangan: 'Ketua',
              satker_kode: 'KPA.W10-A2',
              kode_klasifikasi: 'HM3.1.1',
              tgl_surat: '2027-01-02',
            },
          },
        },
      },
      prepareBinaryData: async (buf, fileName, mimeType) => ({ fileName, mimeType, length: buf.length }),
      httpRequest: async (req) => {
        const u = String(req.url || '');
        if (u.endsWith('/do_login')) return { statusCode: 302, headers: { 'set-cookie': ['ci_session=pdf9981; path=/'] }, body: '' };
        if (u.endsWith('/surat_keluar/act_add')) {
          actAddCalled = true;
          return { statusCode: 500, headers: {}, body: '' };
        }
        if (u.endsWith('/surat_keluar/edt/9981')) {
          return { statusCode: 200, headers: {}, body: buildMockMysimsEditHtml(existingRow) };
        }
        if (u.includes('script.google.com')) {
          return {
            statusCode: 200,
            headers: {},
            body: JSON.stringify({
              status: 'success',
              firestore_synced: true,
              pdf_sk: {
                pdf_base64: Buffer.from('UPDATED_SK_PDF_9981_BYTES_0123456789012345678901234567890123456').toString('base64'),
                pdf_filename: 'SK_Tim_Pengawas_001.pdf',
              },
            }),
          };
        }
        throw new Error('Unexpected URL in force_pdf_only mode: ' + u);
      },
    });
    assert.strictEqual(actAddCalled, false, `${wfLabel}: force_pdf_only must NEVER call act_add`);
    assert.strictEqual(outPdfOnly.length, 1);
    assert.strictEqual(outPdfOnly[0].json.force_pdf_only, true);
    assert.strictEqual(outPdfOnly[0].json.idp, '9981');
  }
}

(async () => {
  await aiAssistantBehaviorPromise;
  await runNotulenBehaviorSuite(notulenExWf, '<GANTI_TRANSKEP_WEBHOOK_KEY>', 'notulen-example');
  if (hasNotulenLive) {
    const prepNode = notulenLiveWf.nodes.find((n) => n.name === 'Validasi & Siapkan Prompt Notulen (Code)');
    const secretMatch = prepNode.parameters.jsCode.match(/expectedSecret\s*=\s*'([^']+)'/);
    assert(secretMatch && secretMatch[1], 'Live transkep-ai-notulen.json missing expectedSecret');
    await runNotulenBehaviorSuite(notulenLiveWf, secretMatch[1], 'notulen-live');
  }
  console.log(`[PASS] Transkep AI Notulen Rapat workflow topology, multimodal Gemini payload & JSON normalizer verified (${hasNotulenLive ? 'example + live local' : 'example CI'}).`);

  const mysimsExWf = JSON.parse(fs.readFileSync('n8n/n8n_workflow_mysims_surat_keluar.example.json', 'utf8'));
  await runMysimsStSuite(mysimsExWf, 'mysims-example');
  await runMysimsSkSuite(mysimsExWf, 'mysims-sk-example');
  const hasMysimsLive = fs.existsSync('n8n/n8n_workflow_mysims_surat_keluar.json');
  if (hasMysimsLive) {
    const mysimsLiveWf = JSON.parse(fs.readFileSync('n8n/n8n_workflow_mysims_surat_keluar.json', 'utf8'));
    await runMysimsStSuite(mysimsLiveWf, 'mysims-live');
    await runMysimsSkSuite(mysimsLiveWf, 'mysims-sk-live');
  }
  console.log(`[PASS] MYSIMS ST Terpadu + SK Surat Keluar (2027 dynamic year & force_pdf_only) verified (${hasMysimsLive ? 'example + live local' : 'example CI'}).`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
