import type {NasMessage,NasOperations} from "./nas-client";

export type ChatAttempt={conversationId:string;messageId:string;text:string;expectedLastMessageId?:string|null;privateSearch?:boolean;failureNotice?:string};

// Restore the original offer from persisted history, never an approval ID or decision.
// Every retry still needs its own exact-query approval from the server.
export function retryChatAttempt(active:string|null,busy:boolean,failedAttempt:ChatAttempt|null,lastMessage:NasMessage|undefined):ChatAttempt|null{
  if(busy||!active)return null;
  if(failedAttempt?.conversationId===active)return failedAttempt;
  if(lastMessage?.role!=="user")return null;
  return {conversationId:active,messageId:lastMessage.id,text:lastMessage.content,privateSearch:lastMessage.privateSearchOffered===true};
}

// Reconcile against the server, not the dropped HTTP stream. Check the
// committed answer first, then an active operation, then the original position.
export type ChatRecoveryPhase="complete"|"changed"|"running"|"blocked"|"retry";
export function chatRecoveryPhase(attempt:ChatAttempt,ops:NasOperations,history:NasMessage[]):ChatRecoveryPhase{
  const index=history.findIndex(m=>m.id===attempt.messageId);
  if(index>=0&&history[index+1]?.role==="assistant")return "complete";
  if(index>=0&&index!==history.length-1)return "changed";
  if(ops.activeChat?.conversationId===attempt.conversationId&&ops.activeChat.messageId===attempt.messageId)return "running";
  if(index<0&&(attempt.expectedLastMessageId===undefined||attempt.expectedLastMessageId!==(history.at(-1)?.id??null)))return "changed";
  if(ops.activeChat||ops.busy)return "blocked";
  return "retry";
}
