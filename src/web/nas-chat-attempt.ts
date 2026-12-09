import type {NasMessage} from "./nas-client";

export type ChatAttempt={conversationId:string;messageId:string;text:string;expectedLastMessageId?:string|null;privateSearch?:boolean};

// Restore the original offer from persisted history, never an approval ID or decision.
// Every retry still needs its own exact-query approval from the server.
export function retryChatAttempt(active:string|null,busy:boolean,failedAttempt:ChatAttempt|null,lastMessage:NasMessage|undefined):ChatAttempt|null{
  if(busy||!active)return null;
  if(failedAttempt?.conversationId===active)return failedAttempt;
  if(lastMessage?.role!=="user")return null;
  return {conversationId:active,messageId:lastMessage.id,text:lastMessage.content,privateSearch:lastMessage.privateSearchOffered===true};
}
