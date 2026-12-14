import { DailyPlacementReport, PlacementEnd, PlacementHandover, PlacementReview } from "@/shared/contracts/placement-care";
import { EditLostFound, AdoptionApplicationInput, AdoptionDecision, AdoptionInput, ClaimInput, LostFoundInput, OwnershipDecision } from "@/shared/contracts/adoption";
import { CaregiverAvailabilityInput, CaregiverInput, CaregiverModeration, CaregiverVersion } from "@/shared/contracts/caregiver-profile";
import { InKindDelivery, InKindInput, MotherRelationship } from "@/shared/contracts/in-kind";
import { CounselingAssignment, CounselingConsent, CounselingInput, CounselingRevoke } from "@/shared/contracts/counseling";
import { NotificationPreferences } from "@/shared/contracts/notifications";
import { OccurrenceQuery, OccurrenceUpdate, ReplaceSchedule, ScheduleInput } from "@/shared/contracts/schedules";
import { ExpenseInput, FundraiserInput, FundraiserReceipt, FundingReceipt, FundingReview, FundingTarget, PublicExpense, PublicFundraiser } from "@/shared/contracts/funding";
import { z } from "zod";
import { AuthChallengeRequest, AuthChallengeResponse, AuthVerifyRequest, PasswordResetInput, PasswordSignInInput } from "@/shared/contracts/auth";
import { CareLogReceipt, CareLogRequest, ConfirmHealthRequest, HealthConfirmation, HealthReportReceipt, HealthReportRequest, PlacementCareInstruction, PrivateCareLog, PrivateHealthRecord, PublicHealthRecord } from "@/shared/contracts/care";
import { CaregiverListQuery, PublicCaregiverSummary } from "@/shared/contracts/caregivers";
import { CatListQuery, CreateCatRequest, CreateSightingRequest, PublicCatDetail, PublicCatSummary, SightingReceipt, UpdateCatRequest } from "@/shared/contracts/cats";
import { ChangeCaretakerRequest, ChangeMembershipRequest, CreateColonyRequest, PublicColony, UpdateColonyRequest } from "@/shared/contracts/colonies";
import { PublicClinic } from "@/shared/contracts/clinics";
import { ArchiveRequest, PageQuery } from "@/shared/contracts/common";
import { MergeDecision, MergeDecisionReceipt, MergeReceipt, MergeRequest, MergeReviewEntry, SimilarCat } from "@/shared/contracts/duplicates";
import { ErrorEnvelope } from "@/shared/contracts/errors";
import { GroupMessage, GroupMessageQuery, SendGroupMessage } from "@/shared/contracts/group-messages";
import { CreateGroupInput, GroupDetail, GroupDto, GroupMemberEntry, GroupMembershipDto, GroupQuery, GroupReviewInput } from "@/shared/contracts/groups";
import { HelpReportDto, HelpRequestInput, ResolveHelpInput, TriageInput } from "@/shared/contracts/help";
import { AcceptanceDto, CreateMissionInput, MissionAcceptanceInput, MissionDto, MissionListItem, MissionMetrics, MissionQuery, MissionUpdateInput, VerifiedMissionActivity } from "@/shared/contracts/missions";
import { MapQuery, PublicMapItem } from "@/shared/contracts/map";
import { CreatePlacementRequest, PlacementDecisionRequest } from "@/shared/contracts/placements";
import { ReadyImageDto, SignedImageDto, UploadCompletionDto, UploadIntentDto, UploadIntentRequest } from "@/shared/contracts/uploads";
import { CapabilitiesDto, CredentialReviewRequest, CredentialStatusDto, MeDto, PublicUserSummary, PutCapabilitiesRequest, UpdateMeRequest } from "@/shared/contracts/users";

/**
 * OpenAPI 3.1 document generated from the runtime zod contracts (T06), so the document and
 * the validators cannot drift. Each operation names the task that implements it; until then
 * it is a contract only and the route does not exist.
 */

type JsonSchema = Record<string, unknown>;

/** Inline every nested schema so components are self-contained and every $ref resolves. */
function toSchema(schema: z.ZodType, io: "input" | "output"): JsonSchema {
  const json = z.toJSONSchema(schema, { io, unrepresentable: "any", reused: "inline", metadata: z.registry() }) as JsonSchema;
  delete json.$schema;
  return json;
}

const REQUESTS = { EditLostFound, OwnershipDecision, PlacementReview, DailyPlacementReport, PlacementEnd, PlacementHandover, AdoptionApplicationInput, AdoptionDecision, AdoptionInput, ClaimInput, LostFoundInput, CaregiverAvailabilityInput, CaregiverInput, CaregiverModeration, CaregiverVersion, InKindDelivery, InKindInput, MotherRelationship, CounselingAssignment, CounselingConsent, CounselingInput, CounselingRevoke, NotificationPreferences, OccurrenceUpdate, ReplaceSchedule, ScheduleInput, ExpenseInput, FundraiserInput, FundingReview, CreateGroupInput, SendGroupMessage, GroupReviewInput, CreateMissionInput, MissionAcceptanceInput, MissionUpdateInput, HelpRequestInput, TriageInput, ResolveHelpInput, MergeDecision, MergeRequest, CareLogRequest, ConfirmHealthRequest, HealthReportRequest, UploadIntentRequest, ArchiveRequest, UpdateCatRequest, CreateSightingRequest, ChangeCaretakerRequest, ChangeMembershipRequest, CreateColonyRequest, UpdateColonyRequest, CredentialReviewRequest, AuthChallengeRequest, AuthVerifyRequest, PasswordResetInput, PasswordSignInInput, UpdateMeRequest, PutCapabilitiesRequest, CreateCatRequest, CreatePlacementRequest, PlacementDecisionRequest };
const RESPONSES = { NotificationPreferences, FundraiserReceipt, FundingReceipt, PublicExpense, PublicFundraiser, GroupDetail, GroupDto, GroupMessage, GroupMemberEntry, GroupMembershipDto, AcceptanceDto, MissionDto, MissionListItem, MissionMetrics, VerifiedMissionActivity, HelpReportDto, PublicClinic, MergeDecisionReceipt, MergeReceipt, MergeReviewEntry, SimilarCat, CareLogReceipt, HealthConfirmation, HealthReportReceipt, PlacementCareInstruction, PrivateCareLog, PrivateHealthRecord, PublicHealthRecord, ReadyImageDto, SignedImageDto, UploadCompletionDto, UploadIntentDto, PublicCatDetail, PublicColony, SightingReceipt, AuthChallengeResponse, MeDto, CapabilitiesDto, CredentialStatusDto, PublicUserSummary, PublicCatSummary, PublicMapItem, PublicCaregiverSummary, ErrorEnvelope };

type Operation = {
  method: "get" | "post" | "put" | "patch" | "delete";
  path: string;
  summary: string;
  task: string;
  auth: boolean;
  query?: z.ZodObject;
  body?: keyof typeof REQUESTS;
  idempotent?: boolean;
  mediaBody?: boolean;
  canonicalRedirect?: boolean;
  success: { status: 200 | 201 | 204; data?: keyof typeof RESPONSES; list?: boolean; jpeg?: boolean; pdf?: boolean };
  errors: number[];
};

const signedQuery = z.object({ token: z.string().min(1).max(512) });

const OPERATIONS: Operation[] = [
  { method: "post", path: "/auth/challenges", summary: "ارسال کد فعال‌سازی", task: "T07", auth: false, body: "AuthChallengeRequest", success: { status: 201, data: "AuthChallengeResponse" }, errors: [422, 429, 503] },
  { method: "post", path: "/auth/verify", summary: "تأیید کد و شروع نشست", task: "T07", auth: false, body: "AuthVerifyRequest", success: { status: 200, data: "MeDto" }, errors: [422, 429] },
  { method: "post", path: "/auth/password", summary: "ورود با نام کاربری و رمز", task: "T07", auth: false, body: "PasswordSignInInput", success: { status: 200, data: "MeDto" }, errors: [403, 422, 429] },
  { method: "post", path: "/auth/password/reset", summary: "بازیابی رمز با کد ایمیل", task: "T07", auth: false, body: "PasswordResetInput", success: { status: 204 }, errors: [403, 422, 429] },
  { method: "post", path: "/auth/logout", summary: "خروج (all=1 برای همهٔ دستگاه‌ها)", task: "T07", auth: true, success: { status: 204 }, errors: [403] },
  { method: "get", path: "/me", summary: "پروفایل خصوصی خود", task: "T07", auth: true, success: { status: 200, data: "MeDto" }, errors: [401] },
  { method: "patch", path: "/me", summary: "ویرایش پروفایل خود", task: "T08", auth: true, body: "UpdateMeRequest", success: { status: 200, data: "MeDto" }, errors: [401, 403, 409, 422] },
  { method: "get", path: "/me/capabilities", summary: "توانمندی‌های خود", task: "T08", auth: true, success: { status: 200, data: "CapabilitiesDto" }, errors: [401] },
  { method: "put", path: "/me/capabilities", summary: "تعیین توانمندی‌ها (صلاحیت دامپزشکی از این مسیر نیست)", task: "T08", auth: true, body: "PutCapabilitiesRequest", success: { status: 200, data: "CapabilitiesDto" }, errors: [401, 403, 422] },
  { method: "get", path: "/me/credentials", summary: "وضعیت صلاحیت‌های حرفه‌ای خود", task: "T09", auth: true, success: { status: 200, data: "CredentialStatusDto", list: true }, errors: [401] },
  { method: "get", path: "/credentials/reviews", summary: "صف خصوصی صلاحیت در انتظار بررسی", task: "T30", auth: true, success: { status: 200 }, errors: [401, 403] },
  { method: "get", path: "/credentials/{id}/evidence", summary: "دریافت مدرک خصوصی صلاحیت در انتظار بررسی", task: "T30", auth: true, success: { status: 200, jpeg: true, pdf: true }, errors: [401, 403, 404, 503] },
  { method: "post", path: "/credentials/{id}/review", summary: "ثبت تصمیم بازبین صلاحیت", task: "T09", auth: true, body: "CredentialReviewRequest", success: { status: 200, data: "CredentialStatusDto" }, errors: [400, 401, 403, 404, 409, 422] },
  { method: "get", path: "/map", summary: "نشانگرهای عمومی نقشه", task: "T11", auth: false, query: MapQuery, success: { status: 200, data: "PublicMapItem", list: true }, errors: [422] },
  { method: "get", path: "/cats", summary: "فهرست عمومی گربه‌ها", task: "T12", auth: false, query: CatListQuery, success: { status: 200, data: "PublicCatSummary", list: true }, errors: [422] },
  { method: "post", path: "/cats", summary: "ثبت گربه", task: "T12", auth: true, body: "CreateCatRequest", success: { status: 201, data: "PublicCatDetail" }, errors: [401, 403, 422] },
  { method: "get", path: "/cats/{id}", summary: "پروندهٔ عمومی گربه", task: "T12", auth: false, success: { status: 200, data: "PublicCatDetail" }, canonicalRedirect: true, errors: [404] },
  { method: "patch", path: "/cats/{id}", summary: "ویرایش نسخه‌دار گربه", task: "T12", auth: true, body: "UpdateCatRequest", success: { status: 200, data: "PublicCatDetail" }, errors: [401, 403, 404, 409, 422] },
  { method: "delete", path: "/cats/{id}", summary: "بایگانی گربه", task: "T12", auth: true, body: "ArchiveRequest", success: { status: 204 }, errors: [401, 403, 404, 409, 422] },
  { method: "post", path: "/cats/{id}/sightings", summary: "ثبت مشاهدهٔ خصوصی", task: "T12", auth: true, body: "CreateSightingRequest", success: { status: 201, data: "SightingReceipt" }, errors: [401, 403, 404, 422] },
  { method: "get", path: "/colonies", summary: "فهرست عمومی کلونی‌ها", task: "T12", auth: false, query: PageQuery, success: { status: 200, data: "PublicColony", list: true }, errors: [422] },
  { method: "post", path: "/colonies", summary: "ایجاد کلونی", task: "T12", auth: true, body: "CreateColonyRequest", success: { status: 201, data: "PublicColony" }, errors: [401, 403, 422] },
  { method: "get", path: "/colonies/{id}", summary: "کلونی عمومی", task: "T12", auth: false, success: { status: 200, data: "PublicColony" }, errors: [404] },
  { method: "patch", path: "/colonies/{id}", summary: "ویرایش نسخه‌دار کلونی", task: "T12", auth: true, body: "UpdateColonyRequest", success: { status: 200, data: "PublicColony" }, errors: [401, 403, 404, 409, 422] },
  { method: "delete", path: "/colonies/{id}", summary: "بایگانی کلونی", task: "T12", auth: true, body: "ArchiveRequest", success: { status: 204 }, errors: [401, 403, 404, 409, 422] },
  { method: "post", path: "/colonies/{id}/memberships", summary: "ثبت شروع یا پایان عضویت گربه", task: "T12", auth: true, body: "ChangeMembershipRequest", success: { status: 200, data: "PublicColony" }, errors: [401, 403, 404, 409, 422] },
  { method: "post", path: "/colonies/{id}/caretakers", summary: "تعیین یا لغو مراقب کلونی", task: "T12", auth: true, body: "ChangeCaretakerRequest", success: { status: 200, data: "PublicColony" }, errors: [401, 403, 404, 409, 422] },
  { method: "post", path: "/uploads/intents", summary: "ایجاد مجوز آپلود عکس خصوصی", task: "T13", auth: true, body: "UploadIntentRequest", success: { status: 201, data: "UploadIntentDto" }, errors: [401, 403, 422, 429, 503] },
  { method: "put", path: "/uploads/{id}/content", summary: "بارگذاری عکس یا ویدئو در قرنطینه", task: "T13", auth: true, query: signedQuery, mediaBody: true, success: { status: 204 }, errors: [401, 403, 404, 409, 422, 429, 503] },
  { method: "get", path: "/uploads/{id}/status", summary: "وضعیت خصوصی بارگذاری", task: "T45", auth: true, success: { status: 200 }, errors: [401, 403, 404] },
  { method: "post", path: "/uploads/{id}/complete", summary: "پاک‌سازی عکس یا آغاز وضعیت پردازش ویدئو", task: "T13", auth: true, success: { status: 200, data: "UploadCompletionDto" }, errors: [401, 403, 404, 409, 422, 429, 503] },
  { method: "get", path: "/uploads/{id}/access", summary: "دریافت پیوند امضاشدهٔ عکس آماده", task: "T13", auth: true, success: { status: 200, data: "SignedImageDto" }, errors: [401, 403, 404] },
  { method: "get", path: "/uploads/{id}/content", summary: "دریافت عکس خصوصی پاک‌سازی‌شده", task: "T13", auth: true, query: signedQuery, success: { status: 200, jpeg: true }, errors: [401, 403, 404, 503] },
  { method: "get", path: "/public-images/{id}", summary: "عکس پاک‌سازی‌شدهٔ پروندهٔ عمومی", task: "T14", auth: false, success: { status: 200, jpeg: true }, errors: [404, 503] },
  { method: "get", path: "/cats/{id}/health-records", summary: "خلاصهٔ عمومی سوابق تأییدشده", task: "T15", auth: false, success: { status: 200, data: "PublicHealthRecord", list: true }, errors: [404] },
  { method: "post", path: "/cats/{id}/health-records", summary: "ثبت گزارش یا اصلاح سابقه", task: "T15", auth: true, body: "HealthReportRequest", success: { status: 201, data: "HealthReportReceipt" }, errors: [401, 403, 404, 422] },
  { method: "get", path: "/cats/{id}/health-records/private", summary: "سوابق پزشکی با کنترل دسترسی", task: "T15", auth: true, success: { status: 200, data: "PrivateHealthRecord", list: true }, errors: [401, 403, 404] },
  { method: "post", path: "/health-records/{id}/confirm", summary: "تأیید و انتخاب انتشار توسط دامپزشک مرتبط", task: "T15", auth: true, body: "ConfirmHealthRequest", success: { status: 200, data: "HealthConfirmation" }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/cats/{id}/care-logs", summary: "یادداشت‌های مجاز مراقبت", task: "T15", auth: true, success: { status: 200, data: "PrivateCareLog", list: true }, errors: [401, 403, 404] },
  { method: "post", path: "/cats/{id}/care-logs", summary: "ثبت مراقبت غیرپزشکی", task: "T15", auth: true, body: "CareLogRequest", success: { status: 201, data: "CareLogReceipt" }, errors: [401, 403, 404, 422] },
  { method: "get", path: "/cats/{id}/similar", summary: "پرونده‌های همسایه برای مقایسهٔ دستی", task: "T16", auth: false, success: { status: 200, data: "SimilarCat", list: true }, errors: [404] },
  { method: "get", path: "/cat-merge-reviews", summary: "صف درخواست‌های باز ادغام", task: "T16", auth: true, success: { status: 200, data: "MergeReviewEntry", list: true }, errors: [401, 403] },
  { method: "patch", path: "/cats/{id}/merge-requests/{mergeId}", summary: "تصمیم بازبین دربارهٔ ادغام", task: "T16", auth: true, body: "MergeDecision", success: { status: 200, data: "MergeDecisionReceipt" }, errors: [401, 403, 404, 409, 422] },
  { method: "post", path: "/cats/{id}/merge-requests", summary: "ثبت درخواست بررسی ادغام", task: "T16", auth: true, body: "MergeRequest", success: { status: 201, data: "MergeReceipt" }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/clinics", summary: "فهرست عمومی کلینیک‌ها", task: "T17", auth: false, query: PageQuery, success: { status: 200, data: "PublicClinic", list: true }, errors: [422] },
  { method: "get", path: "/clinics/{id}", summary: "پروفایل عمومی کلینیک", task: "T17", auth: false, success: { status: 200, data: "PublicClinic" }, errors: [404] },
  { method: "get", path: "/help-requests", summary: "فهرست گزارش‌های مجاز", task: "T18", auth: true, success: { status: 200, data: "HelpReportDto", list: true }, errors: [401, 403] },
  { method: "post", path: "/help-requests", summary: "ثبت گزارش با شواهد خصوصی", task: "T18", auth: true, body: "HelpRequestInput", success: { status: 201, data: "HelpReportDto" }, errors: [401, 403, 404, 422, 429, 503] },
  { method: "get", path: "/help-requests/{id}", summary: "خواندن گزارش مجاز", task: "T18", auth: true, success: { status: 200, data: "HelpReportDto" }, errors: [401, 403, 404] },
  { method: "post", path: "/help-requests/{id}/triage", summary: "تعیین شدت، مسئول و مهلت", task: "T18", auth: true, body: "TriageInput", success: { status: 200, data: "HelpReportDto" }, errors: [401, 403, 404, 409, 422] },
  { method: "post", path: "/help-requests/{id}/resolve", summary: "پایان رسیدگی با پاسخ ثبت‌شده", task: "T18", auth: true, body: "ResolveHelpInput", success: { status: 200, data: "HelpReportDto" }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/help-requests/{id}/evidence/{mediaId}", summary: "خواندن عکس خصوصی گزارش", task: "T18", auth: true, success: { status: 200, jpeg: true }, errors: [401, 403, 404, 503] },
  { method: "get", path: "/missions", summary: "فهرست مأموریت‌ها", task: "T19", auth: true, query: MissionQuery, success: { status: 200, data: "MissionListItem", list: true }, errors: [401, 403, 422] },
  { method: "get", path: "/me/activity", summary: "سوابق تأییدشدهٔ مأموریت خود", task: "T53", auth: true, success: { status: 200, data: "VerifiedMissionActivity", list: true }, errors: [401, 403] },
  { method: "get", path: "/missions/metrics", summary: "شاخص‌های تجمیعی مأموریت برای بازبین", task: "T53", auth: true, success: { status: 200, data: "MissionMetrics" }, errors: [401, 403] },
  { method: "post", path: "/missions", summary: "ایجاد مأموریت توسط مسئول گزارش", task: "T19", auth: true, body: "CreateMissionInput", success: { status: 201, data: "MissionDto" }, errors: [401, 403, 404, 409, 422] },
  { method: "post", path: "/missions/{id}/acceptances", summary: "پذیرش اتمیک مأموریت", task: "T19", auth: true, body: "MissionAcceptanceInput", idempotent: true, success: { status: 201, data: "AcceptanceDto" }, errors: [400, 401, 403, 404, 409, 422] },
  { method: "post", path: "/missions/{id}/updates", summary: "انصراف، ثبت نتیجه یا تأیید پایان مأموریت", task: "T19", auth: true, body: "MissionUpdateInput", success: { status: 200, data: "MissionDto" }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/groups/{id}", summary: "جزئیات گروه و عضویت حساب", task: "T22", auth: true, success: { status: 200, data: "GroupDetail" }, errors: [401, 403, 404] },
  { method: "get", path: "/groups/{id}/messages", summary: "پیام‌های گروه و بازیابی پس از قطع اتصال", task: "T22", auth: true, query: GroupMessageQuery, success: { status: 200, data: "GroupMessage", list: true }, errors: [401, 403, 404, 422] },
  { method: "post", path: "/groups/{id}/messages", summary: "ثبت پیام گروه با شناسهٔ تکرار امن", task: "T22", auth: true, body: "SendGroupMessage", success: { status: 201, data: "GroupMessage" }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/groups", summary: "فهرست گروه‌های عمومی و محلی", task: "T21", auth: false, query: GroupQuery, success: { status: 200, data: "GroupDto", list: true }, errors: [422] },
  { method: "post", path: "/groups", summary: "ایجاد گروه", task: "T21", auth: true, body: "CreateGroupInput", success: { status: 201, data: "GroupDto" }, errors: [401, 403, 422] },
  { method: "post", path: "/groups/{id}/membership-requests", summary: "عضویت یا درخواست ورود", task: "T21", auth: true, success: { status: 200, data: "GroupMembershipDto" }, errors: [401, 403, 404] },
  { method: "get", path: "/groups/{id}/membership-requests", summary: "صف درخواست و فهرست اعضا برای مدیر و ناظر", task: "T21", auth: true, success: { status: 200, data: "GroupMemberEntry", list: true }, errors: [401, 403, 404] },
  { method: "post", path: "/groups/{id}/membership-requests/review", summary: "تصمیم عضویت و نقش", task: "T21", auth: true, body: "GroupReviewInput", success: { status: 200, data: "GroupMembershipDto" }, errors: [401, 403, 404, 409, 422] },
  { method: "delete", path: "/groups/{id}/membership", summary: "خروج یا پس گرفتن درخواست ورود", task: "T21", auth: true, success: { status: 200, data: "GroupMembershipDto" }, errors: [401, 403, 404, 409] },
  { method: "get", path: "/in-kind-pledges", summary: "تعهدهای غیرنقدی حساب جاری", task: "T31", auth: true, success: { status: 200 }, errors: [401, 403] },
  { method: "post", path: "/in-kind-pledges", summary: "ثبت تعهد کمک غیرنقدی", task: "T31", auth: true, body: "InKindInput", idempotent: true, success: { status: 201 }, errors: [400, 401, 403, 404, 409, 422] },
  { method: "post", path: "/in-kind-pledges/{id}/deliveries", summary: "تأیید تحویل کامل توسط گیرنده", task: "T31", auth: true, body: "InKindDelivery", success: { status: 200 }, errors: [401, 403, 404, 409, 422] },
  { method: "post", path: "/cats/{id}/relationships", summary: "ثبت رابطهٔ مادر و بچه در انتظار بررسی", task: "T31", auth: true, body: "MotherRelationship", success: { status: 201 }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/funding-reviews", summary: "صف بازبینی مالی", task: "T23", auth: true, success: { status: 200 }, errors: [401, 403] },
  { method: "get", path: "/fundraisers", summary: "درخواست‌های حمایت منتشرشده", task: "T23", auth: false, query: FundingTarget, success: { status: 200, data: "PublicFundraiser", list: true }, errors: [404, 422] },
  { method: "post", path: "/fundraisers", summary: "ثبت درخواست حمایت در انتظار بررسی", task: "T23", auth: true, body: "FundraiserInput", idempotent: true, success: { status: 201, data: "FundraiserReceipt" }, errors: [400, 401, 403, 404, 409, 422] },
  { method: "post", path: "/fundraisers/{id}/reviews", summary: "بررسی مستقل درخواست حمایت", task: "T23", auth: true, body: "FundingReview", success: { status: 200, data: "FundraiserReceipt" }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/expenses", summary: "فهرست عمومی هزینه‌ها", task: "T23", auth: false, query: FundingTarget, success: { status: 200, data: "PublicExpense", list: true }, errors: [404, 422] },
  { method: "post", path: "/expenses", summary: "ثبت هزینهٔ بیرون از درگاه", task: "T23", auth: true, body: "ExpenseInput", idempotent: true, success: { status: 201, data: "FundingReceipt" }, errors: [400, 401, 403, 404, 409, 422] },
  { method: "post", path: "/expenses/{id}/reviews", summary: "بررسی مستقل هزینه", task: "T23", auth: true, body: "FundingReview", success: { status: 200, data: "FundingReceipt" }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/expenses/{id}/invoice", summary: "خواندن فاکتور عمومی یا نسخهٔ خصوصی مجاز", task: "T23", auth: false, success: { status: 200, jpeg: true }, errors: [401, 403, 404, 503] },
  { method: "get", path: "/counseling-requests", summary: "درخواست‌های خصوصی حساب جاری", task: "T29", auth: true, success: { status: 200 }, errors: [401, 403] },
  { method: "post", path: "/counseling-requests", summary: "ثبت درخواست خصوصی مشاوره", task: "T29", auth: true, body: "CounselingInput", success: { status: 201 }, errors: [401, 403, 422] },
  { method: "get", path: "/counseling-requests/{id}", summary: "پروندهٔ خصوصی فرد یا مشاور تخصیص‌یافته", task: "T29", auth: true, success: { status: 200 }, errors: [401, 403, 404] },
  { method: "post", path: "/counseling-requests/{id}/consents", summary: "ثبت رضایت نسخه‌دار فرد", task: "T29", auth: true, body: "CounselingConsent", success: { status: 201 }, errors: [401, 403, 404, 409, 422] },
  { method: "post", path: "/counseling-requests/{id}/revoke-consent", summary: "ابطال رضایت", task: "T29", auth: true, body: "CounselingRevoke", success: { status: 200 }, errors: [401, 403, 404, 409, 422] },
  { method: "post", path: "/counseling-requests/{id}/assignments", summary: "تخصیص مشاور دارای صلاحیت", task: "T29", auth: true, body: "CounselingAssignment", success: { status: 201 }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/counseling-requests/reviews", summary: "صف تخصیص مشاوره بدون متن خصوصی", task: "T29", auth: true, success: { status: 200 }, errors: [401, 403] },
  { method: "get", path: "/notifications", summary: "صندوق اعلان‌های حساب جاری", task: "T27", auth: true, query: PageQuery, success: { status: 200 }, errors: [401, 403, 422] },
  { method: "patch", path: "/notifications/{id}/read", summary: "علامت‌گذاری اعلان به‌عنوان خوانده‌شده", task: "T27", auth: true, success: { status: 200 }, errors: [401, 403, 404] },
  { method: "get", path: "/notifications/preferences", summary: "ترجیحات اعلان", task: "T27", auth: true, success: { status: 200, data: "NotificationPreferences" }, errors: [401, 403] },
  { method: "put", path: "/notifications/preferences", summary: "ذخیرهٔ ترجیحات اعلان", task: "T27", auth: true, body: "NotificationPreferences", success: { status: 200, data: "NotificationPreferences" }, errors: [401, 403, 422] },
  { method: "get", path: "/schedules", summary: "برنامه‌های حساب جاری", task: "T25", auth: true, success: { status: 200 }, errors: [401, 403] },
  { method: "post", path: "/schedules", summary: "ساخت برنامه و نوبت‌ها", task: "T25", auth: true, body: "ScheduleInput", idempotent: true, success: { status: 201 }, errors: [400, 401, 403, 404, 409, 422] },
  { method: "patch", path: "/schedules/{id}/future", summary: "تغییر نوبت‌های آینده", task: "T25", auth: true, body: "ReplaceSchedule", success: { status: 200 }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/occurrences", summary: "نوبت‌های مجاز در بازه", task: "T25", auth: true, query: OccurrenceQuery, success: { status: 200 }, errors: [401, 403, 422] },
  { method: "patch", path: "/occurrences/{id}", summary: "ویرایش یک نوبت", task: "T25", auth: true, body: "OccurrenceUpdate", success: { status: 200 }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/adoption-listings", summary: "فهرست آگهی‌های سرپرستی", task: "T28", auth: false, success: { status: 200 }, errors: [] },
  { method: "post", path: "/adoption-listings", summary: "ثبت آگهی سرپرستی", task: "T28", auth: true, body: "AdoptionInput", success: { status: 201 }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/adoption-listings/{id}/applications", summary: "درخواست‌های خصوصی سرپرستی", task: "T28", auth: true, success: { status: 200 }, errors: [401, 403, 404] },
  { method: "post", path: "/adoption-listings/{id}/applications", summary: "درخواست خصوصی سرپرستی", task: "T28", auth: true, body: "AdoptionApplicationInput", success: { status: 201 }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/adoption-applications/reviews", summary: "صف خصوصی درخواست‌های آگهی‌های سرپرستی خود", task: "T30", auth: true, success: { status: 200 }, errors: [401, 403] },
  { method: "post", path: "/adoption-applications/{id}/decision", summary: "تصمیم دربارهٔ درخواست سرپرستی", task: "T28", auth: true, body: "AdoptionDecision", success: { status: 200 }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/ownership-claims", summary: "ادعاهای خود فرد یا صف بازبین", task: "T28", auth: true, query: z.object({ review: z.literal("1").optional(), catId: z.uuid().optional() }), success: { status: 200 }, errors: [401, 403, 422] },
  { method: "get", path: "/ownership-claims/{id}", summary: "جزئیات خصوصی ادعا", task: "T28", auth: true, success: { status: 200 }, errors: [401, 403, 404] },
  { method: "get", path: "/ownership-claims/{id}/proof", summary: "تصویر خصوصی مدرک ادعا", task: "T28", auth: true, success: { status: 200, jpeg: true }, errors: [401, 403, 404, 503] },
  { method: "post", path: "/ownership-claims/{id}/decision", summary: "تصمیم بازبین یا پس‌گرفتن ادعا", task: "T28", auth: true, body: "OwnershipDecision", success: { status: 200 }, errors: [401, 403, 404, 409, 422] },
  { method: "post", path: "/ownership-claims", summary: "ثبت ادعای خصوصی مالکیت", task: "T28", auth: true, body: "ClaimInput", success: { status: 201 }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/lost-found-reports", summary: "گزارش‌های خصوصی حساب جاری", task: "T28", auth: true, success: { status: 200 }, errors: [401, 403] },
  { method:"put", path:"/lost-found-reports/{id}", summary:"ویرایش گزارش خود", task:"T28", auth:true, body:"EditLostFound", success:{ status:200 }, errors:[401,403,404,409,422] },
  { method:"delete", path:"/lost-found-reports/{id}", summary:"حذف گزارش خود", task:"T28", auth:true, success:{ status:200 }, errors:[401,403,404] },
  { method: "post", path: "/lost-found-reports", summary: "ثبت گزارش گمشده یا پیداشده", task: "T28", auth: true, body: "LostFoundInput", success: { status: 201 }, errors: [401, 403, 404, 422] },
  { method: "get", path: "/caregivers/{id}", summary: "پروفایل عمومی نگهدارنده", task: "T28", auth: true, success: { status: 200, data: "PublicCaregiverSummary" }, errors: [401, 403, 404] },
  { method: "get", path: "/caregivers/{id}/reviews", summary: "نظرهای منتشرشدهٔ درخواست‌دهندگان", task: "T28", auth: true, query: PageQuery, success: { status: 200 }, errors: [401, 403, 404, 422] },
  { method: "get", path: "/admin/caregiver-profiles", summary: "صف بررسی محتوا یا نگهداری فعال با پروفایل تعلیق‌شده", task: "T30", auth: true, query: z.object({ suspended: z.literal("1").optional() }), success: { status: 200 }, errors: [401, 403] },
  { method: "get", path: "/caregivers", summary: "فهرست عمومی نگهدارندگان بر اساس دسترسی", task: "T28", auth: false, query: CaregiverListQuery, success: { status: 200, data: "PublicCaregiverSummary", list: true }, errors: [422] },
  { method: "get", path: "/me/caregiver-profile", summary: "پروفایل خصوصی خود نگهدارنده", task: "T28", auth: true, success: { status: 200 }, errors: [401, 403] },
  { method: "put", path: "/me/caregiver-profile", summary: "ذخیرهٔ پیش‌نویس نگهدارنده", task: "T28", auth: true, body: "CaregiverInput", success: { status: 200 }, errors: [401, 403, 409, 422] },
  { method: "post", path: "/me/caregiver-profile/submit", summary: "ارسال پروفایل برای بررسی محتوا", task: "T28", auth: true, body: "CaregiverVersion", success: { status: 200 }, errors: [401, 403, 409, 422] },
  { method: "put", path: "/me/caregiver-profile/availability", summary: "ذخیرهٔ بازه‌های دسترس‌پذیری", task: "T28", auth: true, body: "CaregiverAvailabilityInput", success: { status: 200 }, errors: [401, 403, 409, 422] },
  { method: "post", path: "/admin/caregiver-profiles/{id}/decisions", summary: "تصمیم دربارهٔ انتشار محتوای پروفایل", task: "T28", auth: true, body: "CaregiverModeration", success: { status: 200 }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/placements/{id}", summary: "جزئیات خصوصی نگهداری برای طرفین", task: "T28", auth: true, success: { status: 200 }, errors: [401, 403, 404] },
  { method: "get", path: "/placements/{id}/care-instructions", summary: "دستور خصوصی دامپزشک در خانهٔ موقت فعال", task: "T49", auth: true, success: { status: 200, data: "PlacementCareInstruction", list: true }, errors: [401, 403, 404] },
  { method: "post", path: "/placements/{id}/handover", summary: "تأیید یک طرف برای تحویل", task: "T28", auth: true, body: "PlacementHandover", success: { status: 200 }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/placements/{id}/reports", summary: "گزارش‌های خصوصی نگهداری", task: "T28", auth: true, success: { status: 200 }, errors: [401, 403, 404] },
  { method: "post", path: "/placements/{id}/reports", summary: "ثبت گزارش روزانهٔ نگهدارنده", task: "T28", auth: true, body: "DailyPlacementReport", success: { status: 201 }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/placements/{id}/report-images/{mediaId}", summary: "خواندن تصویر خصوصی گزارش نگهداری", task: "T28", auth: true, success: { status: 200, jpeg: true }, errors: [401, 403, 404, 503] },
  { method: "post", path: "/placements/{id}/reviews", summary: "نظر کور پس از پایان نگهداری", task: "T28", auth: true, body: "PlacementReview", success: { status: 201 }, errors: [401, 403, 404, 409, 422] },
  { method: "post", path: "/placements/{id}/end", summary: "تأیید پایان نگهداری", task: "T28", auth: true, body: "PlacementEnd", success: { status: 200 }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/me/placement-cats", summary: "پرونده‌های قابل انتخاب حساب جاری", task: "T67", auth: true, success: { status: 200 }, errors: [401, 403] },
  { method: "get", path: "/placements/{id}/contact", summary: "تماس خصوصی با مجوز طرف مقابل", task: "T28", auth: true, success: { status: 200 }, errors: [401, 403, 404] },
  { method: "put", path: "/placements/{id}/contact", summary: "اشتراک یا ابطال راه تماس خصوصی", task: "T28", auth: true, success: { status: 200 }, errors: [401, 403, 404, 409, 422] },
  { method: "post", path: "/placement-requests/{id}/cancel", summary: "انصراف پیش از تحویل", task: "T28", auth: true, success: { status: 200 }, errors: [401, 403, 404, 409, 422] },
  { method: "post", path: "/placements/{id}/complaints", summary: "ثبت گزارش خصوصی تخلف نگهداری", task: "T30", auth: true, success: { status: 201 }, errors: [401, 403, 404, 422] },
  { method: "get", path: "/admin/placement-complaints", summary: "صف رسیدگی به تخلف نگهداری", task: "T30", auth: true, success: { status: 200 }, errors: [401, 403] },
  { method: "post", path: "/admin/placement-complaints/{id}/decision", summary: "تصمیم نسخهٔ جاری گزارش تخلف", task: "T30", auth: true, success: { status: 200 }, errors: [401, 403, 404, 409, 422] },
  { method: "get", path: "/placement-requests", summary: "درخواست‌های نگهداری خود طرفین", task: "T28", auth: true, success: { status: 200 }, errors: [401, 403] },
  { method: "post", path: "/placement-requests", summary: "درخواست نگهداری", task: "T28", auth: true, body: "CreatePlacementRequest", idempotent: true, success: { status: 201 }, errors: [400, 401, 403, 404, 409, 422] },
  { method: "post", path: "/placement-requests/{id}/decision", summary: "پذیرش یا رد درخواست", task: "T28", auth: true, body: "PlacementDecisionRequest", idempotent: true, success: { status: 200 }, errors: [400, 401, 403, 404, 409, 422] },
];

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

function queryParameters(query: z.ZodObject) {
  return Object.entries(query.shape).map(([name, field]) => {
    const schema = field as z.ZodType;
    return { name, in: "query", required: !schema.safeParse(undefined).success, schema: toSchema(schema, "input") };
  });
}

function buildOperation(op: Operation) {
  const meta = { $ref: "#/components/schemas/Meta" };
  const dataSchema = op.success.data ? (op.success.list ? { type: "array", items: ref(op.success.data) } : ref(op.success.data)) : { type: "object" };
  const parameters = [
    ...Array.from(op.path.matchAll(/\{(\w+)\}/g), ([, name]) => ({
      name, in: "path", required: true, schema: { type: "string", format: "uuid" },
    })),
    ...(op.query ? queryParameters(op.query) : []),
    ...(op.idempotent ? [{ name: "Idempotency-Key", in: "header", required: true, schema: { type: "string", minLength: 8, maxLength: 128 } }] : []),
  ];
  return {
    summary: op.summary,
    description: `پیاده‌سازی در ${op.task}؛ تا آن زمان فقط قرارداد است.`,
    "x-task": op.task,
    ...(op.auth ? { security: [{ session: [] }] } : { security: [] }),
    ...(parameters.length ? { parameters } : {}),
    ...(op.body ? { requestBody: { required: true, content: { "application/json": { schema: ref(op.body) } } } } : {}),
    ...(op.mediaBody ? { requestBody: { required: true, content: Object.fromEntries(
      ["image/jpeg", "image/png", "image/webp", "video/mp4"].map((type) => [type, { schema: { type: "string", format: "binary" } }]),
    ) } } : {}),
    responses: {
      [op.success.status]:
        op.success.status === 204
          ? { description: "موفق، بدون بدنه" }
          : {
              description: "موفق",
              content: op.success.jpeg
                ? {
                    "image/jpeg": { schema: { type: "string", format: "binary" } },
                    ...(op.success.pdf && { "application/pdf": { schema: { type: "string", format: "binary" } } }),
                  }
                : { "application/json": { schema: { type: "object", required: ["data", "meta"], properties: { data: dataSchema, meta } } } },
            },
      ...(op.canonicalRedirect ? { 307: {
        description: "هدایت به پروندهٔ اصلی",
        headers: { Location: { schema: { type: "string" } } },
      } } : {}),
      ...Object.fromEntries(
        op.errors.map((status) => [status, { description: "خطا", content: { "application/json": { schema: ref("ErrorEnvelope") } } }]),
      ),
    },
  };
}

export function buildOpenApiDocument() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const op of OPERATIONS) {
    paths[op.path] ??= {};
    paths[op.path]![op.method] = buildOperation(op);
  }
  const schemas: Record<string, JsonSchema> = {
    Meta: {
      type: "object",
      required: ["requestId"],
      properties: { requestId: { type: "string" }, nextCursor: { type: ["string", "null"] } },
    },
  };
  for (const [name, schema] of Object.entries(REQUESTS)) schemas[name] = toSchema(schema, "input");
  for (const [name, schema] of Object.entries(RESPONSES)) schemas[name] = toSchema(schema, "output");

  return {
    openapi: "3.1.0",
    info: { title: "CatBuzz API", version: "1.0.0-draft", description: "قرارداد /api/v1 (docs/07). عملیات بدون پیاده‌سازی با x-task مشخص شده‌اند." },
    servers: [{ url: "/api/v1" }],
    components: {
      schemas,
      securitySchemes: { session: { type: "apiKey", in: "cookie", name: "catbuzz_session" } },
    },
    paths,
  };
}
