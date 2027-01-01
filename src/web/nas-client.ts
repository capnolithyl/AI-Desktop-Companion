import type {VoiceChunkContext} from "./nas-voice";
import {importCompanionProfile,exportCompanionProfile,type CompanionProfile} from "../companion-profile";
import type {UserFact,CharacterFact,InterestItem,MemoryConversation} from "../memory-client";
import type {SessionSummary} from "../memory-budget";
export type NasChat=MemoryConversation;
export type LearningSettings={user:boolean;character:boolean;sessions?:boolean;extractionProvider?:"active"|"groq"};
export type LearningStatus={
  settings:LearningSettings;queued:number;failed:number;
  lastFailure?:{stage:string;provider:string;requestedModel:string;createdAt:number;diagnostic?:FailureDiagnostic}|null;
  lastOutcome:{saved:number;reviewQueued:number;processedAt:number;proposed?:number;validated?:number;entries:{kind:string;description:string;evidence:string;status:string}[]}|null;
  reviews:{id:number;kind:string;description:string;evidence:string;targetId:number|null;current:string|null}[];
  history:{id:number;kind:string;previous:string;replacement:string;changedAt:number}[];
};
export type LibrarySnapshot={facts:UserFact[];characterFacts:CharacterFact[];interests:InterestItem[];sessionSummaries:SessionSummary[]};
export type CloudProvider="nvidia"|"openrouter"|"gemini"|"groq"|"cerebras"|"arli"|"custom";
export type ResearchMode="off"|"simple"|"strict";
export type ResearchEngine="legacy"|"native";
export type NasSource={url:string;title:string;kind:"preview"|"page"|"notion"|"cached-web";publishedDate:string|null;id?:string;syncedAt?:number;fetchedAt?:number;fromCache?:boolean;priorTurn?:boolean;coverage?:string};
export type NasTiming={contextCompaction?:{status:string;calls:number;originalHistoryChars:number;beforeChars:number;afterChars:number;checkpointChars:number;estimatedBeforeTokens:number;estimatedAfterTokens:number;coveredMessages:number;omittedMessages:number;recentMessages:number};promptBudget?:{systemChars:number;foundationChars:number;directoryChars:number;profilePromptChars:number;runtimeChars:number;checkpointChars:number;historyChars:number;toolSchemaChars:number};mode:ResearchMode;totalMs:number;firstTextMs:number|null;modelCalls:number;stages:{stage:string;startMs:number;elapsedMs:number;success:boolean;errorCode?:string}[];inference?:{stage:string;finishReason:string|null;inputTokens?:number|null;cachedInputTokens?:number;outputTokens:number|null;reasoningTokens:number|null;maxTokens:number;reasoningEffort?:string;sawDone?:boolean;engineTiming?:{ttftMs?:number;prefillMs?:number;generationMs?:number;totalMs?:number;prefillTokensPerSecond?:number;generationTokensPerSecond?:number}}[]};
export type NasRetrievalEvent={tool:"find_knowledge"|"read_knowledge"|"read_dungeon"|"search_dungeon"|"search_web"|"request_public_search"|"read_webpage";count:number;status:"completed"|"unsuccessful";scope?:"outline"|"scenes"|"excerpt"|"full"|"manuscript"|"ordered"};
export type NasInference={truncated?:boolean;requestTimeoutMs?:number;firstOutputTimeoutMs?:number;streamIdleTimeoutMs?:number;failedAt?:number;previousAttempts?:NasInference[];dungeonUsed?:boolean;researchTask?:unknown;provider:CloudProvider;requestedModel:string;actualModel:string|null;outcome:"completed"|"failed";upstreamStatus?:number|null;errorCode?:string;sources?:NasSource[];retrievalEvents?:NasRetrievalEvent[];timing?:NasTiming};
export type NasMessage={id:string;role:"user"|"assistant";content:string;createdAt:number;inference?:NasInference;privateSearchOffered?:boolean};
export type ProviderEntry={provider:CloudProvider;model:string;models:string[];configured:boolean;credentialSource:"nas"|"environment"|"missing";imageInput:"unsupported";nativeTools:"unverified";baseUrl?:string;customNativeTools?:boolean};
export type ReasoningEffort="auto"|"none"|"low"|"medium"|"high"|"xhigh";
export type TokenTotals={calls:number;input:number;output:number;reasoning:number;failed:number;missingInput:number;missingOutput:number};
export type TokenWindows=Record<"minute"|"hour"|"day"|"utcToday",TokenTotals>;
export type TokenUsage={observedAt:number;since:number;groups:Record<CloudProvider,{total:TokenWindows;models:Record<string,TokenWindows>;sources:Record<"chat"|"brain-lab"|"memory",TokenTotals>;quota:ProviderQuota}>};
export type TimingDistribution={count:number;mean:number|null;p50:number|null;p95:number|null;min:number|null;max:number|null};
export type PerformanceGroup={provider:string;model:string;actualModels:string[];calls:number;failedCalls:number;turns:number;failedTurns:number;metrics:Record<string,TimingDistribution>;daily:{date:string;metrics:Record<string,TimingDistribution>}[]};
export type PerformanceReport={schema:string;version:number;observedAt:number;since:number;days:number;unit:string;truncated:boolean;coverage:{calls:number;chatTraces:number;brainLabTraces:number};groups:PerformanceGroup[];notes:string[]};
export type NasModels={arliCompletionTokens?:number;arliTimeoutSeconds?:number;arliFirstOutputSeconds?:number;arliStreamIdleSeconds?:number;inferenceProviderLock?:"arli"|"custom"|null;localEngine?:"strata"|"radiance";nativeStreaming?:boolean;provider:CloudProvider;model:string;historyChars:number;autoCompaction?:boolean;compactionThresholdChars?:number;compactionTargetTokens?:number;cerebrasTier?:"trial"|"paid";reasoningEffort?:ReasoningEffort|null;reasoningOptions?:ReasoningEffort[];providers:ProviderEntry[]};
export type NasModelPatch={arliCompletionTokens?:number;arliTimeoutSeconds?:number;arliFirstOutputSeconds?:number;arliStreamIdleSeconds?:number;baseUrl?:string;customNativeTools?:boolean;nativeStreaming?:boolean;provider:CloudProvider;model?:string;apiKey?:string;clearKey?:boolean;select?:boolean;historyChars?:number;autoCompaction?:boolean;compactionThresholdChars?:number;compactionTargetTokens?:number;cerebrasTier?:"trial"|"paid";reasoningEffort?:ReasoningEffort};
export type NasFact={id:number;fact:string;category:string;updatedAt:number};
export type NasBuild={version:string;commit:string;backendHash:string|null;actualBackendHash:string};
export type UpdatePhase="checking"|"current"|"available"|"installing"|"deferred"|"updated"|"failed"|"rolled-back";
export type UpdateChannel="stable"|"preview";
export type UpdateAction="check"|"install"|"switch-stable"|"switch-preview";
export type UpdateRecord={channel?:UpdateChannel;phase:UpdatePhase;installed:string|null;available:string|null;at:number};
export type NasUpdateStatus={build:NasBuild;pending:UpdateAction|null;host:(UpdateRecord&{checkedAt:number|null;lastBackup:number|null;history:UpdateRecord[]})|null};
export type CodingEvent={at:number;kind:string;text:string;exitCode?:number};
export type CodingFile={path:string;content:string};
export type CodingJobSummary={id:string;projectId:string;projectName:string;resumeId?:string;task:string;model:string;state:string;steps:number;stepLimit?:number;wallMs?:number;phase?:string;snapshotNotice?:string;budgetReason?:string;summary:string;digest:string|null;createdAt:number;updatedAt:number;publishState:string;publication?:{url:string;branch:string};fileCount:number;eventCount:number};
export type CodingJob=Omit<CodingJobSummary,"fileCount"|"eventCount">&{files:CodingFile[];events:CodingEvent[]};
export type CodingStatus={enabled:boolean;publishRepository:string|null;activeId:string|null;limits:{steps:number;wallMs:number;minSteps?:number;maxSteps?:number;minMinutes?:number;maxMinutes?:number};jobs:CodingJobSummary[]};
export type NasOperations={busy:boolean;memoryEngine?:"sqlite"|"hindsight"|"obsidian";hindsightBackend?:"legacy"|"local";memoryBusy?:boolean;activeChat?:{id:string;conversationId?:string;messageId?:string|null;stopping:boolean}|null};
export type ModelResidencyState="loaded"|"loading"|"unloaded"|"failed"|"unreachable"|"unknown";
export type NasModelResidency={provider:CloudProvider;model:string;state:ModelResidencyState};
export type NasVoiceReference={revision:string;filename:string;transcript:string;sizeBytes:number;original:boolean;presets?:{id:string;name:string;filename:string}[];activePresetId?:string|null;engine?:"pocket"|"omnivoice";omniAvailable?:boolean;steps?:number;lastEngine?:"pocket"|"omnivoice"|"pocket-fallback"|null};
export type NasVoiceReferenceUpdate={action:"save"|"restore"|"engine"|"preset-activate"|"preset-delete";presetId?:string;presetName?:string;engine?:"pocket"|"omnivoice";steps?:number;expectedRevision:string;confirm:true;transcript?:string;filename?:string;audioBase64?:string};
export type NasTtsEvent={messageId:string;chunkIndex:number;chunkCount:number|null;duringGeneration?:boolean;timestamp:number;textChars:number;nasElapsedMs:number;status:"synthesized"|"cancelled"|"failed";actualEngine?:"omnivoice"|"pocket"|"pocket-fallback"|null;requestedEngine?:"omnivoice"|"pocket";selectedSteps?:number|null;actualSteps?:number|null;backend?:string|null;audioDurationMs?:number;synthesisMs?:number;relayElapsedMs?:number;realTimeFactor?:number;fallbackReason?:string;failedAttemptMs?:number;errorCode?:string};
export type NasStatus=NasModels&NasOperations&{build?:NasBuild;privateSearchAvailable?:boolean;voiceAvailable?:boolean};
export type PrivateSearchApproval={id:string;digest:string;query:string;destination:string;expiresAt:number};
export type FailureDiagnostic={kind:string;httpStatus?:number|null;code?:string|null;elapsedMs?:number;timeoutMs?:number;headersMs?:number;firstOutputMs?:number;inputChars?:number|null;attempt?:number;quotaHeaders?:Record<string,string>};
export type LearningEvent={id:number;conversationId:string|null;assistantId:string|null;kind:"outcome"|"failed"|"queued"|"skipped"|"recall"|"search"|"deferred";createdAt:number;payload:{saved?:number;reviewQueued?:number;entries?:{description:string;status:string;kind:string}[];stage?:string;diagnostic?:FailureDiagnostic;provider?:string;requestedModel?:string;validated?:number;proposed?:number;reason?:string;lines?:string[];title?:string;detail?:string}};
export type ImportCategory="facts"|"interests"|"character"|"summaries"|"messages";
export type ImportCounts={queued:number;sending:number;done:number;uncertain:number;skipped:number};
export type HindsightImportStatus=ImportCounts&{enabled:boolean;archivePending?:boolean;byCategory:Record<ImportCategory,ImportCounts>;issues:{key:string;status:string;reason:string;documentId:string;bank:string}[]};
export type HindsightImportPreview={digest:string;ready:number;total:number;page:number;pages:number;counts:Partial<Record<ImportCategory,{total:number;ready:number;blocked:number}>>;rows:{key:string;category:ImportCategory;status:string;reason:string|null;text:string|null}[]};
export type HindsightSettings={backend?:"legacy"|"local";mode:"sqlite"|"hindsight";retrievalStrategy?:"automatic"|"on-demand";capture:boolean;captureCharacter?:boolean;dreams:boolean;dailyBatches:number;dailyDreams:number};
export type HindsightStatus=HindsightSettings&{obsidianOnly?:boolean;obsidianAvailable?:boolean;privacyMode?:"standard"|"personal";selectedBackend?:"legacy"|"local";busy:boolean;lastError:string|null;lastRecallMs:number|null;lastRecallBanks?:{bank:string;status:string;elapsedMs:number;count:number;diagnostic?:FailureDiagnostic}[];lastProbe:boolean|null;queued:number;uncertain:number;batchesToday:number;dreamsToday:number;models:{id:string;name:string;content:string;lastRefreshedAt:string|null}[];runs:{kind:string;at:number;status:string;detail:unknown;modelId:string|null}[]};
export type HindsightMemory={id:string;text:string;fact_type?:string;type?:string;state?:string;context?:string;document_id?:string|null;mentioned_at?:string|null;occurred_start?:string|null;occurred_end?:string|null;created_at?:string|null;edited_at?:string|null;tags?:string[];metadata?:Record<string,unknown>;source_fact_ids?:string[];source_memory_ids?:string[];entities?:unknown[]};
export type HindsightLibraryPage={backend:"legacy"|"local";scope:"owner"|"character";offset:number;limit:number;total:number|null;items:HindsightMemory[]};
export type HindsightLibraryFilters={backend:"legacy"|"local";scope:"owner"|"character";offset?:number;limit?:number;q?:string;type?:string};
export type AuditSettings={enabled:boolean;provider:"nvidia"|"groq"|"active"|"arli"|"custom";dailyBatches:number};
export type AuditEvidence={kind:string;role:string;date:string|null;text:string;truncated?:boolean};
export type AuditRecord={id:string;bank:string;memory:HindsightMemory;fingerprint:string;reviewHash:string;evidence:AuditEvidence[];sources:{id:string;text:string;evidence:AuditEvidence[]}[];sourceCount:number};
export type AuditBatch={schema:"mikan-memory-audit-batch";version:1;batchId:string;backend:"legacy"|"local";createdAt:string;instructions:string;records:AuditRecord[]};
export type AuditFinding={id:string;bank:string;fingerprint:string;action:"correct"|"retire"|"review";status:"pending"|"uncertain"|"stale";reason:string;evidence:string;correction:string;record:AuditRecord;reviewer:string};
export type AuditStatus={backend:"legacy"|"local";settings:AuditSettings;running:boolean;lastError:string;coverage:{total:number;reviewed:number;remaining:number;blocked:number;scannedAt:number}|null;reviewed:number;pending:number;findings:AuditFinding[];externalPending:boolean;batchesToday:number;nextAttemptAt:number|null};
export type ProviderQuota={provider:CloudProvider;observedAt:number;requestsLastMinute:number;minuteLimit:number|null;remainingMinute:number|null;requestsToday:number|null;dayLimit:number|null;remainingDay:number|null;cooldownUntil:number|null;waitMs:number;reason:string|null;lastResponse:ProviderResponse|null;lastRejection:ProviderResponse|null};
export type ProviderResponse={status:number;at:number;headers:Record<string,string>;stream?:boolean};
export type KnowledgePage={id:string;title:string;url:string;characters:number;syncedAt?:number;fetchedAt?:number;chunkCount?:number;lastEdited?:string;projectPaths?:string[]};
export type NotionSourceMode="active"|"paused"|"disabled";
export type NotionSource={id:string;title:string;kind:string;mode:NotionSourceMode;cachedPages:number;lastSyncedAt?:number;error?:string|null};
export type KnowledgeStatus={connected:boolean;allowNotionLocal:boolean;allowNotionCloud:boolean;cacheWeb:boolean;allPages:boolean;selected:string[];sources?:NotionSource[]|null;available:{id:string;title:string;kind:string;url:string;parents?:string[]}[];job:{state:string;done:number;title:string;sourceId?:string;error:string|null;retry?:{operation:string;attempt:number;max:number;waitSeconds:number}|null};pages:KnowledgePage[];webPages:KnowledgePage[]};
export type KnowledgeDocument={title:string;url:string;content:string;relatedPages?:{title:string;url:string}[];missingRelatedPages?:number};
export type DungeonProposal={id:string;conversationId:string;title:string;reason:string;markdown:string;filename:string;digest:string;status:"pending"|"approved"|"rejected";createdAt:number;resolvedAt:number|null};
export type DungeonProposalStatus={enabled:boolean;canPublish:boolean;destination?:string;items:DungeonProposal[]};
export class NasRequestError extends Error {
  constructor(message:string,readonly status:number){super(message);}
}
export type SentinelReport={id:string;time:number;status:string;width:number|null;speed:number|null;busy:number|null;expected_width:number;expected_speed:number};
export type SentinelStatus={enabled:boolean;fresh:boolean;ageSeconds:number|null;latest:SentinelReport|null;incident:{since:number;report:SentinelReport}|null;lastHealthy:SentinelReport|null;event:{id:string;kind:"degraded"|"recovered";time:number;report:SentinelReport}|null};
export class NasClient {
  sentinel(){return this.json<SentinelStatus>("sentinel",{signal:AbortSignal.timeout(5000)});}
  constructor(private readonly key:string){}
  private async request(path:string,options:RequestInit={}){
    const response=await fetch("/api/"+path,{...options,cache:"no-store",headers:{
      Authorization:"Bearer "+this.key,...(options.body?{"Content-Type":"application/json"}:{}),...options.headers}});
    if(!response.ok){const body=await response.json().catch(()=>({}));throw new NasRequestError(body.error||"NAS request failed ("+response.status+")",response.status);}
    return response;
  }
  private async json<T>(path:string,options?:RequestInit):Promise<T>{return (await this.request(path,options)).json();}
  memoryDiagnostics(){return this.json<unknown>("diagnostics/memory-export",{signal:AbortSignal.timeout(90000)});}
  setObsidianOnly(enabled:boolean){return this.json<HindsightStatus>("obsidian-only",{method:"PUT",body:JSON.stringify({enabled})});}
  hindsight(){return this.json<HindsightStatus>("hindsight");}
  private hindsightLibraryPath(filters:HindsightLibraryFilters,suffix="",id?:string){const q=new URLSearchParams({backend:filters.backend,scope:filters.scope,...(filters.offset!==undefined?{offset:String(filters.offset)}:{}),...(filters.limit!==undefined?{limit:String(filters.limit)}:{}),...(filters.q?{q:filters.q}:{}),...(filters.type?{type:filters.type}:{}),...(id?{id}:{})});return "hindsight/library"+suffix+"?"+q;}
  hindsightLibrary(filters:HindsightLibraryFilters,signal?:AbortSignal){return this.json<HindsightLibraryPage>(this.hindsightLibraryPath(filters),{signal});}
  hindsightMemory(filters:HindsightLibraryFilters,id:string){return this.json<{item:HindsightMemory}>(this.hindsightLibraryPath(filters,"",id));}
  hindsightCuration(filters:HindsightLibraryFilters){return this.json<{curate:boolean}>(this.hindsightLibraryPath(filters,"/capabilities"));}
  hindsightCurate(filters:HindsightLibraryFilters,id:string,action:"edit"|"invalidate"|"restore",text?:string){return this.json<{ok:boolean}>(this.hindsightLibraryPath(filters,"",id),{method:"PATCH",body:JSON.stringify({action,text,confirm:true})});}
  hindsightRecall(filters:HindsightLibraryFilters,query:string){return this.json<{items:HindsightMemory[];diagnostics:{bank:string;status:string;count:number;elapsedMs:number}[]}>(this.hindsightLibraryPath(filters,"/recall"),{method:"POST",body:JSON.stringify({query})});}
  memoryAudit(){return this.json<AuditStatus>("hindsight/audit");}
  auditAction<T=AuditStatus>(backend:"legacy"|"local",action:string,args:object={}){return this.json<T>("hindsight/audit",{method:"POST",body:JSON.stringify({backend,action,...args}),signal:AbortSignal.timeout(180000)});}
  hindsightImport(){return this.json<HindsightImportStatus>("hindsight/import");}
  previewHindsightImport(categories:ImportCategory[],page=0){return this.json<HindsightImportPreview>("hindsight/import",{method:"POST",body:JSON.stringify({action:"preview",categories,page})});}
  changeHindsightImport(action:string,args:object={}){return this.json<HindsightImportStatus>("hindsight/import",{method:"POST",body:JSON.stringify({action,...args})});}
  probeHindsight(backend?:HindsightSettings["backend"]){return this.json<HindsightStatus>("hindsight/probe",{method:"POST",body:JSON.stringify({backend})});}
  saveHindsight(settings:HindsightSettings){return this.json<HindsightStatus>("hindsight",{method:"PUT",body:JSON.stringify(settings)});}
  updates(){return this.json<NasUpdateStatus>("updates");}
  requestUpdate(action:UpdateAction){return this.json<{queued:string}>("updates",{method:"POST",body:JSON.stringify({action})});}
  createLabChat(){return this.json<NasChat>("brain-lab/chat",{method:"POST",body:"{}"});}
  closeLabChat(){return this.json<{ok:boolean}>("brain-lab/chat",{method:"DELETE"});}
  dungeonProposals(){return this.json<DungeonProposalStatus>("dungeon-proposals");}
  reviewDungeonProposal(item:DungeonProposal,action:"approve"|"reject"){return this.json<DungeonProposalStatus>("dungeon-proposals",{method:"POST",body:JSON.stringify({id:item.id,digest:item.digest,action,confirm:true})});}
  dismissDungeonProposal(id:string){return this.json<DungeonProposalStatus>("dungeon-proposals",{method:"POST",body:JSON.stringify({id,action:"dismiss"})});}
  knowledge(){return this.json<KnowledgeStatus>("knowledge");}
  knowledgeAction(action:string,args:object={}){return this.json<KnowledgeStatus>("knowledge",{method:"POST",body:JSON.stringify({action,...args})});}
  knowledgeDocument(kind:"notion"|"web",id:string){return this.json<KnowledgeDocument>("knowledge/document?"+new URLSearchParams({kind,id}));}
  research(){return this.json<{mode:ResearchMode;engine?:ResearchEngine}>("research");}
  saveResearch(mode:ResearchMode,engine?:ResearchEngine){return this.json<{mode:ResearchMode;engine?:ResearchEngine}>("research",{method:"PUT",body:JSON.stringify({mode,engine})});}
  testResearch(){return this.json<{ok:boolean;count:number}>("research/test",{method:"POST",body:"{}"});}
  tokenUsage(){return this.json<TokenUsage>("token-usage",{signal:AbortSignal.timeout(10000)});}
  models(){return this.json<NasModels>("models");}
  performance(days:1|7|30){return this.json<PerformanceReport>("performance?days="+days);}
  refreshCustomModels(){return this.json<NasModels>("models/custom",{method:"POST",signal:AbortSignal.timeout(20000)});}
  refreshArliModels(){return this.json<NasModels>("models/arli",{signal:AbortSignal.timeout(20000)});}
  saveModels(patch:NasModelPatch){return this.json<NasModels>("models",{method:"PUT",body:JSON.stringify(patch)});}
  voiceReference(signal?:AbortSignal){return this.json<NasVoiceReference>("voice/reference",{signal});}
  async voiceReferenceAudio(signal?:AbortSignal){return (await this.request("voice/reference/audio",{signal})).arrayBuffer();}
  saveVoiceReference(update:NasVoiceReferenceUpdate,signal?:AbortSignal){return this.json<NasVoiceReference>("voice/reference",{method:"POST",body:JSON.stringify(update),signal});}
  async speak(text:string,signal:AbortSignal,onEngine?:(engine:string|null)=>void,context?:VoiceChunkContext){const response=await this.request("voice/speak",{method:"POST",body:JSON.stringify({text,...context}),signal});onEngine?.(response.headers.get("x-mikan-voice-engine"));return response.arrayBuffer();}
  status(){return this.json<NasStatus>("status",{signal:AbortSignal.timeout(8000)});}
  modelResidency(signal:AbortSignal){return this.json<NasModelResidency>("model-residency",{signal});}
  codingStatus(signal?:AbortSignal){return this.json<CodingStatus>("coding",{signal});}
  codingJob(id:string,signal?:AbortSignal){return this.json<CodingJob>("coding/job?"+new URLSearchParams({id}),{signal});}
  codingAction<T=unknown>(action:string,body:object={}){return this.json<T>("coding",{method:"POST",body:JSON.stringify({action,...body})});}
  operations(signal?:AbortSignal){return this.json<NasOperations>("operations",{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(5000)]):AbortSignal.timeout(5000)});}
  stopChat(id:string){return this.json<NasOperations>("chat/stop",{method:"POST",body:JSON.stringify({id}),signal:AbortSignal.timeout(8000)});}
  async profile(){return importCompanionProfile(await this.json<unknown>("profile"));}
  async saveProfile(profile:CompanionProfile){return importCompanionProfile(await this.json<unknown>("profile",{method:"PUT",body:JSON.stringify(exportCompanionProfile(profile))}));}
  async chats(signal?:AbortSignal){return (await this.json<{conversations:NasChat[]}>("conversations",{signal})).conversations;}
  createChat(){return this.json<NasChat>("conversations",{method:"POST",body:"{}"});}
  voiceDiagnostics(id:string,signal?:AbortSignal){return this.json<{ttsEvents:NasTtsEvent[]}>("conversations/"+encodeURIComponent(id)+"/voice-diagnostics",{signal});}
  chatExport(id:string){return this.json<{service:"nas";configuredProvider:CloudProvider;configuredModel:string;serverBuild:NasStatus["build"];conversation:string;messages:NasMessage[];memoryEvents:LearningEvent[];ttsEvents?:NasTtsEvent[]}>("conversations/"+encodeURIComponent(id)+"/export");}
  async messages(id:string,signal?:AbortSignal){return (await this.json<{messages:NasMessage[]}>("conversations/"+encodeURIComponent(id)+"/messages",{signal})).messages;}
  async facts(){return (await this.json<{memories:NasFact[]}>("memories")).memories;}
  addFact(fact:string){return this.json("memories",{method:"POST",body:JSON.stringify({fact})});}
  removeFact(id:number){return this.json("memories/"+id,{method:"DELETE"});}
  learningEvents(after?:number){return this.json<{cursor:number;items:LearningEvent[]}>("learning/events"+(after===undefined?"":"?after="+after));}
  learningDiagnostics(id:string){return this.json<{events:LearningEvent[]}>("learning/diagnostics/"+encodeURIComponent(id));}
  learning(){return this.json<LearningStatus>("learning");}
  saveLearning(settings:LearningSettings){return this.json<LearningSettings>("learning",{method:"PUT",body:JSON.stringify(settings)});}
  retryLearning(){return this.json<{count:number}>("learning/retry",{method:"POST",body:"{}"});}
  resolveLearning(id:number,action:"accept"|"dismiss"){return this.json("learning/review",{method:"POST",body:JSON.stringify({id,action})});}
  library(){return this.json<LibrarySnapshot>("library");}
  memoryAction<T=unknown>(action:string,args:object){return this.json<T>("library",{method:"POST",body:JSON.stringify({action,args})});}
  decidePrivateSearch(request:PrivateSearchApproval,approve:boolean){return this.json<{ok:boolean}>("chat/private-search/decision",{method:"POST",body:JSON.stringify({id:request.id,digest:request.digest,approve}),signal:AbortSignal.timeout(8000)});}
  async chat(id:string,text:string,onDelta:(text:string)=>void,attempt?:{messageId:string;expectedLastMessageId?:string|null;privateSearch?:boolean;labReasoningEffort?:ReasoningEffort;streamSpeech?:boolean},onPreview?:(text:string,speechMessageId?:string)=>void,signal?:AbortSignal,onPrivateSearch?:(request:PrivateSearchApproval|null)=>void,lab?:{started:(id:string)=>void;report:(value:unknown)=>void}):Promise<NasMessage>{
    const response=await this.request("chat",{method:"POST",body:JSON.stringify({conversationId:id,text,...attempt,streamNative:!!onPreview}),signal});
    if(!response.body)throw new Error("No response stream");
    const reader=response.body.getReader(),decoder=new TextDecoder();
    let buffer="",complete:NasMessage|undefined;
    function event(packet:string){
      const lines=packet.split("\n"),kind=lines.find(line=>line.startsWith("event:"))?.slice(6).trim();
      const payload=lines.find(line=>line.startsWith("data:"))?.slice(5).trim();
      if(!payload)return;
      const data=JSON.parse(payload);
      if(kind==="delta"&&typeof data.text==="string")onDelta(data.text);
      if(kind==="preview"&&typeof data.text==="string")onPreview?.(data.text,typeof data.speechMessageId==="string"?data.speechMessageId:undefined);
      if(kind==="lab-start")lab?.started(data.id);
      if(kind==="lab-report")lab?.report(data);
      if(kind==="private-search")onPrivateSearch?.(data.request as PrivateSearchApproval|null);
      if(kind==="error")throw new Error(data.error||"Model failed");
      if(kind==="done")complete=data.message as NasMessage;
    }
    try{
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        buffer+=decoder.decode(value,{stream:true});
        let at;while((at=buffer.indexOf("\n\n"))>=0){event(buffer.slice(0,at));buffer=buffer.slice(at+2);}
      }
      if(buffer.trim())event(buffer);
      if(!complete)throw new Error("Reply interrupted. Retry to recover the saved answer or request it again.");
      return complete;
    }finally{reader.releaseLock();}
  }
}


