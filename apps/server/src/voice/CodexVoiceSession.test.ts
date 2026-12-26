import { expect, it } from "@effect/vitest";
import { CodexVoiceSession, type CodexVoiceOptions } from "./CodexVoiceSession.ts";

function fixture(
  mode: "account" | "plus" | "apiKey" | "denied",
  askAgent: CodexVoiceOptions["askAgent"],
) {
  const appServer = `
 const expected="Promptician session: current frontend mobile, client OS Android, mode live voice, server OS Windows";
 const send=v=>console.log(JSON.stringify(v));
 const ask=(id,prompt="Check playback")=>send({id,method:"item/tool/call",params:{tool:"ask_selected_agent",arguments:{prompt}}});
 require("node:readline").createInterface({input:process.stdin}).on("line",line=>{
   const m=JSON.parse(line);
   if ((m.method==="thread/start" && !m.params.baseInstructions.includes(expected)) ||
       (m.method==="thread/realtime/start" && !m.params.prompt.includes(expected))) {
     send({id:m.id,error:{message:"missing live client"}});return;
   }
   switch(m.method){
    case "initialize":send({id:m.id,result:{}});break;
    case "account/read":send({id:m.id,result:{account:{planType:"${mode === "plus" ? "plus" : "pro"}",type:"${mode === "apiKey" ? "apiKey" : "chatgpt"}"}}});break;
    case "thread/start":send({id:m.id,result:{thread:{id:"ephemeral"}}});break;
    case "thread/realtime/start":
      send({id:m.id,result:{}});
      if("${mode}"==="denied")send({method:"thread/realtime/error",params:{message:"Voice unavailable"}});
      else {ask("first"); ask("correction","Focus on performers"); ask("repeat");}
      break;
    case "thread/realtime/stop":process.exit(0);
    default:
      if(m.id==="repeat") send({id:"status",method:"item/tool/call",params:{tool:"check_task_status",arguments:{}}});
      if(m.id==="status" && m.result.contentItems[0].text==="Checking performers") send({method:"thread/realtime/sdp",params:{sdp:"answer"}});
   }
 });
 `;
  return new CodexVoiceSession({
    client: { surface: "mobile", os: "Android", serverOs: "Windows", mode: "live voice" },
    command: process.execPath,
    args: ["-e", appServer],
    cwd: process.cwd(),
    checkStatus: async () => "Checking performers",
    askAgent,
  });
}

it("passes a correction during work, suppresses the original retry and cancels its wait on hangup", async () => {
  const asked: string[] = [];
  const pending = Promise.withResolvers<string>();
  let waiting: AbortSignal | undefined;
  const session = fixture("account", (prompt, signal) => {
    asked.push(prompt);
    waiting = signal;
    return pending.promise;
  });
  try {
    expect(await session.start("offer")).toBe("answer");
    expect(asked).toEqual(["Check playback", "Focus on performers"]);
  } finally {
    session.close();
    pending.resolve("done");
  }
  expect(waiting?.aborted).toBe(true);
});

it.each([
  ["apiKey", "Sign in to Codex with your ChatGPT account"],
  ["denied", "Voice unavailable"],
  ["plus", "ChatGPT Pro"],
] as const)("rejects %s without an API fallback", async (mode, reason) => {
  const session = fixture(mode, async () => "unused");
  try {
    await expect(session.start("offer")).rejects.toThrow(reason);
  } finally {
    session.close();
  }
});
