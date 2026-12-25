import type { Atlas, Entry, WordRef } from "../atlas/types";
import type { Progress, Settings } from "../store/store";
import { GRAMMAR_CATEGORIES, classifyDailyGrammar, type GrammarCategoryId } from "./grammar";
import { hashSeed, headwordPattern, normalize, shuffle, splitPair } from "./text";

interface GrammarFrameSpec {
  id: GrammarCategoryId;
  label: string;
  formula: string;
  usageVi: string;
  promptEn: string;
  promptVi: string;
  starter: string;
  example: string;
}

export interface WordCue {
  id: string;
  word: string;
  ipa: string;
  pos: string;
  zh: string;
  collocations: { en: string; vi: string }[];
  family: string[];
  exampleEn?: string;
  role: "new" | "old";
}

export interface SentenceDrillPrompt {
  frame: GrammarFrameSpec;
  newWords: WordCue[];
  oldWords: WordCue[];
  hasOldPool: boolean;
}

export interface SentenceEvaluation {
  passed: boolean;
  grammarOk: boolean;
  detectedGrammarId: GrammarCategoryId;
  grammarMessage: string;
  oldWordsOk: boolean;
  matchedOldWords: string[];
  missingOldWords: string[];
  newWordsOk: boolean;
  matchedNewWords: string[];
  missingNewWords: string[];
  collocationsUsed: string[];
  mechanicsOk: boolean;
  mechanicsNotes: string[];
  summaryMessage: string;
}

export type WordMatchCue = Pick<WordCue, "id" | "word" | "family" | "collocations">;

interface EvaluateSentenceOptions {
  sentence: string;
  frameId: GrammarCategoryId;
  newWords: readonly WordMatchCue[];
  oldWords: readonly WordMatchCue[];
}

const FRAME_DETAILS: Record<
  GrammarCategoryId,
  Omit<GrammarFrameSpec, "id" | "label">
> = {
  wh_question: {
    formula: "Wh- (What/Why/Where/When/Who/How) + trợ động từ + S + V?",
    usageVi: "Dùng để hỏi thông tin cụ thể khi giao tiếp hoặc mở rộng câu trả lời IELTS.",
    promptEn: "Ask a natural question to find out more details in this situation.",
    promptVi: "Đặt một câu hỏi Wh- tự nhiên để hỏi thêm chi tiết (nhớ kết thúc bằng ?).",
    starter: "Why do people usually ... ?",
    example: "Why do students visit the public library every weekend?",
  },
  yesno_question: {
    formula: "Do/Does/Did/Am/Is/Are/Have/Has + S + V/bổ ngữ?",
    usageVi: "Đảo trợ động từ lên trước chủ ngữ để xác nhận đúng/sai nhanh chóng.",
    promptEn: "Ask a direct Yes/No question to check something with a partner.",
    promptVi: "Đặt một câu hỏi Yes/No có đảo trợ động từ lên đầu câu (kết thúc bằng ?).",
    starter: "Do you often ... ?",
    example: "Did you borrow three interesting books from the library yesterday?",
  },
  modal_question: {
    formula: "Can/Could/Would/Should/May + S + V nguyên mẫu?",
    usageVi: "Mở đầu bằng động từ khuyết thiếu để nhờ vả, xin phép hoặc đề nghị lịch sự.",
    promptEn: "Make a polite request, offer, or suggestion in an everyday conversation.",
    promptVi: "Đặt một câu đề nghị hoặc hỏi lịch sự bằng Modal (kết thúc bằng ?).",
    starter: "Could you please ... ?",
    example: "Could you lend me a library card for this afternoon?",
  },
  conditional: {
    formula: "If / Unless + S + V (điều kiện), S + will/can/V (kết quả).",
    usageVi: "Nêu giả thiết và kết quả tương ứng để lập luận logic khi nói.",
    promptEn: "What would happen under a specific condition? Give condition + result.",
    promptVi: "Nêu một giả thiết và kết quả đầy đủ 2 vế câu với If / Unless.",
    starter: "If I have enough time, I will ...",
    example: "If the library stays open late, students will study there more often.",
  },
  concession: {
    formula: "Although / Even though + S + V, S + V (hoặc Despite + N/V-ing, S + V).",
    usageVi: "Nối hai ý trái ngược nhau để câu nói có chiều sâu và tự nhiên hơn.",
    promptEn: "Contrast an obstacle or surprise with what actually happens.",
    promptVi: "Diễn đạt hai vế trái ngược nhau bằng Although / Even though / Despite.",
    starter: "Although it was ..., I still ...",
    example: "Although the library was crowded, we found a quiet table to study.",
  },
  cause_purpose: {
    formula: "S + V + because + S + V (hoặc so that / in order to + V).",
    usageVi: "Giải thích lý do hoặc mục đích của hành động, rất hay dùng trong IELTS Part 1–3.",
    promptEn: "Explain why someone does this or what goal they want to achieve.",
    promptVi: "Nêu rõ nguyên nhân hoặc mục đích bằng because / so that / in order to.",
    starter: "People often ... because ...",
    example: "I go to the library early because I need a quiet place to focus.",
  },
  time_clause: {
    formula: "When / While / As soon as / Before / After / Until + S + V, S + V.",
    usageVi: "Sắp xếp trình tự thời gian giữa hai hành động rõ ràng.",
    promptEn: "Connect two events in time using when, while, as soon as, before, after, or until.",
    promptVi: "Nối hai hành động theo mốc thời gian đầy đủ 2 vế câu.",
    starter: "When I arrived at ..., I ...",
    example: "When I arrived at the library, I checked out two novels immediately.",
  },
  relative: {
    formula: "Danh từ + who / which / that / where / whose + mệnh đề bổ nghĩa.",
    usageVi: "Mô tả kỹ hơn một người, vật hoặc địa điểm ngay trong cùng một câu.",
    promptEn: "Describe a person, place, or thing in detail using a relative clause.",
    promptVi: "Dùng mệnh đề quan hệ (who / which / that / where) để bổ nghĩa cho danh từ.",
    starter: "I know a place where people can ...",
    example: "The librarian who works at our school recommends helpful books every week.",
  },
  there_be: {
    formula: "There + is / are / was / were + danh từ + địa điểm/thời gian.",
    usageVi: "Giới thiệu sự tồn tại của người, vật hoặc cơ sở vật chất tại một nơi.",
    promptEn: "Describe what exists in a place or situation around you.",
    promptVi: "Giới thiệu một sự vật hoặc địa điểm hiện hữu bằng cấu trúc There is/are.",
    starter: "There are many ... in ...",
    example: "There are thousands of useful books in the city public library.",
  },
  passive: {
    formula: "S + am/is/are/was/were + V3/V-ed (+ by ...).",
    usageVi: "Nhấn mạnh đối tượng chịu tác động thay vì người thực hiện hành động.",
    promptEn: "Focus on what happens to an object or place rather than who does it.",
    promptVi: "Đặt câu bị động (be + V3/V-ed) để nhấn mạnh đối tượng nhận hành động.",
    starter: "This ... was built / used by ...",
    example: "The old library building was renovated by local workers last summer.",
  },
  perfect: {
    formula: "S + have / has / had + V3/V-ed (+ ...).",
    usageVi: "Chia sẻ trải nghiệm đã từng làm hoặc việc vừa hoàn thành có kết quả tới hiện tại.",
    promptEn: "Share an experience you have had or something already completed.",
    promptVi: "Dùng thì hoàn thành (have/has/had + V3/V-ed) để nói về trải nghiệm hoặc kết quả.",
    starter: "I have already ...",
    example: "She has borrowed five English novels from this library since January.",
  },
  continuous: {
    formula: "S + am / is / are / was / were + V-ing (+ ...).",
    usageVi: "Diễn tả hành động đang diễn ra ngay lúc nói hoặc trong giai đoạn hiện tại.",
    promptEn: "Describe an action currently in progress right now or these days.",
    promptVi: "Diễn tả hành động đang diễn ra bằng thì tiếp diễn (be + V-ing).",
    starter: "Right now, I am ...",
    example: "Students are preparing for their upcoming exams in the reading room now.",
  },
  future_modal: {
    formula: "S + will / going to / can / should / must + V nguyên mẫu.",
    usageVi: "Nêu dự định tương lai, khả năng hoặc lời khuyên trực tiếp.",
    promptEn: "Talk about a plan, ability, or advice using will, going to, can, or should.",
    promptVi: "Nêu kế hoạch tương lai hoặc lời khuyên với will / going to / can / should.",
    starter: "We should / will ...",
    example: "Our neighborhood will build a modern digital library next year.",
  },
  comparative: {
    formula: "S + V + more/-er ... than ... (hoặc the most/-est / as ... as).",
    usageVi: "So sánh hai lựa chọn, địa điểm hoặc thói quen để trả lời câu hỏi đánh giá.",
    promptEn: "Compare two options, habits, or places clearly in one sentence.",
    promptVi: "Viết câu so sánh bằng more/-er ... than, the most/-est hoặc as ... as.",
    starter: "Studying here is more ... than ...",
    example: "Reading in a quiet library is more effective than studying at home.",
  },
  imperative: {
    formula: "V nguyên mẫu (+ tân ngữ) / Don't + V / Please + V.",
    usageVi: "Đưa ra hướng dẫn, lời khuyên hành động hoặc nhắc nhở ngắn gọn, trực diện.",
    promptEn: "Give a clear instruction, tip, or reminder to a friend or visitor.",
    promptVi: "Đặt một câu mệnh lệnh hoặc hướng dẫn bắt đầu bằng động từ nguyên mẫu / Please / Don't.",
    starter: "Please remember to ...",
    example: "Please bring your library card to the reading room today.",
  },
  past_simple: {
    formula: "S + V-ed / V2 (bất quy tắc) (+ mốc quá khứ).",
    usageVi: "Kể lại sự việc đã xảy ra và kết thúc trong quá khứ.",
    promptEn: "Tell a short memory or event that happened at a past time.",
    promptVi: "Kể lại một sự việc đã xảy ra trong quá khứ bằng V-ed hoặc V2.",
    starter: "Yesterday, I ...",
    example: "I borrowed two history books from the school library yesterday afternoon.",
  },
  present_simple: {
    formula: "S + V(s/es) / am-is-are (+ trạng từ tần suất).",
    usageVi: "Diễn đạt thói quen hằng ngày, sự thật chung hoặc trạng thái hiện tại.",
    promptEn: "Describe a regular habit, routine, or general fact in the present.",
    promptVi: "Nêu một thói quen hiện tại hoặc sự thật hiển nhiên ở thì hiện tại đơn.",
    starter: "Every week, I usually ...",
    example: "Our community library opens at eight o'clock every morning except Sunday.",
  },
};

export const GRAMMAR_FRAME_SPECS: readonly GrammarFrameSpec[] = GRAMMAR_CATEGORIES.map((cat) => ({
  id: cat.id,
  label: cat.label,
  ...FRAME_DETAILS[cat.id],
}));

const FRAME_BY_ID = new Map<GrammarCategoryId, GrammarFrameSpec>(
  GRAMMAR_FRAME_SPECS.map((spec) => [spec.id, spec]),
);

const QUESTION_FRAMES = new Set<GrammarCategoryId>([
  "wh_question",
  "yesno_question",
  "modal_question",
]);

const NON_PASSIVE_ADJ = new Set(
  "red tired excited happy sad cold warm open closed interested surprised worried bored scared ready hungry angry late early dark quiet full empty clean dirty wet dry good bad married crowded pleased fried boiled baked roasted cooked grilled".split(
    " ",
  ),
);

const NON_CONTINUOUS_ING = new Set(
  "nothing something everything anything morning evening ceiling building wedding spring ring king thing wing string bring sing during interesting boring exciting amazing surprising tiring confusing annoying worrying disappointing relaxing satisfying frightening shocking moving challenging demanding promising encouraging willing missing".split(
    " ",
  ),
);

const PAST_PARTICIPLE_SET = new Set(
  "been gone done made seen taken given written spoken known found built bought caught taught thought brought kept left sent spent lost won met paid read said told had broken chosen driven eaten fallen forgotten frozen hidden ridden risen shaken shown shrunk sung sunk swum thrown worn torn born sworn woken stolen".split(
    " ",
  ),
);

const INVARIANT_PAST_VERBS = new Set(
  "put cut hit hurt let set shut cost read spread split bet quit broadcast".split(" "),
);

const IRREG_PAST_SET = new Set(
  "arose awoke bore beat became began bent bound bit bled blew broke bred brought built burnt burst bought caught chose clung came crept dealt dug did drew dreamt drank drove ate fell fed felt fought found fled flung flew forbade forgot forgave froze got gave went ground grew hung had heard hid held kept knelt knew laid led leant leapt learnt left lent lay lit lost made meant met paid proved rode rang rose ran said saw sought sold sent sewed shook shed shone shot showed shrank sang sank sat slept slid slung spoke sped spent spilt spun spat sprang stood stole stuck stung stank strode struck strung swore swept swelled swam swung took taught tore told thought threw trod understood undertook upset woke wore wove wept won wound withdrew wrote was were".split(
    " ",
  ),
);

const AUX_AND_MODALS = new Set(
  "am is are was were be been being have has had do does did will would can could shall should may might must ought isn't aren't wasn't weren't haven't hasn't hadn't don't doesn't didn't won't wouldn't can't cannot couldn't shan't shouldn't mayn't mightn't mustn't 'm 're 's 've 'd 'll".split(
    " ",
  ),
);

const COMMON_BASE_VERBS = new Set(
  "accept achieve act adapt add admire admit adopt advise afford agree allow analyze analyse answer apologize appear apply appreciate approach argue arrange arrive ask assist assume attach attack attempt attend avoid bake balance ban become begin behave belong benefit blame blow boil book borrow break breathe bring build burn buy calculate call cancel care carry catch cause celebrate challenge change check choose claim clarify classify clean climb close collect combine come comment commit communicate compare compete complain complete concentrate conclude confirm conflict confuse connect consider consist construct consume contact contain continue control convince cook cooperate cope correct cost count cover create criticize cross cry cut damage dance debate decide decorate decrease defend define delay delete deliver demand demonstrate deny depend describe deserve design destroy detect determine develop devote die differ direct disappear discourage discover discuss display distinguish distribute divide donate doubt draw dress drink drive drop earn eat edit educate eliminate emerge emphasize employ enable encounter encourage end enforce engage enhance enjoy ensure enter establish estimate evaluate evolve examine exceed exchange exclude exercise exist expand expect experience explain explore export expose extend face fail fall feed feel fight fill find finish fit fix fly focus follow forbid force forget form found freeze fry gain gather generate get give go govern grab grant greet grow guarantee guess guide handle happen harm hate have hear help hesitate hide highlight hire hit hold hope hurt identify ignore illustrate imagine impact implement imply import impose impress improve include incorporate indicate influence inform initiate injure insist inspire install instruct integrate intend interact interpret interrupt introduce invest investigate involve isolate issue join judge jump justify keep kick kill know last laugh launch lead learn leave lend let lie lift like link listen live locate lock look lose love maintain make manage manufacture mark match matter maximize mean measure meet melt mention mind minimize miss mix monitor motivate move need negotiate note notice obey object observe obtain occur occupy offend offer open operate oppose order organize overcome owe own pack paint participate pass pause pay perform permit persuade pick place plan play point pollute pose possess post postpone pour practice practise praise predict prefer prepare preserve press pretend prevail prevent prioritize proceed process produce prohibit promote propose protect prove provide publish pull punish purchase pursue push put qualify question quote rain raise reach react read realize realise recall receive recognize recognise recommend record recover recycle reduce refer reflect reform regard register regulate reject relate release rely remain remember remind remove repair replace reply report represent request require rescue research resemble reserve resign resist resolve respond restore restrict retain retire return reveal review revise reward ride ring risk ruin run rush satisfy save say scan schedule score scream search secure see seek seem select sell send sense separate serve set settle shape share shine shock shoot show shut sign signal sing sink sit skip sleep slide slip smell smile snow solve sort sound speak specify spend split spread squeeze stabilize stand start state stay steal stick stimulate stop store strengthen stress stretch strike struggle study submit succeed suffer suggest suit summarize supply suppose surprise surround survive suspect suspend sustain swim switch symbolize tackle take talk target taste teach tear tell tend test thank think threaten throw tidy touch trace track trade train transfer transform translate transport travel treat trigger trim trouble trust try turn undergo underline understand undertake unite unlock update upgrade upload urge use utilize value vary verify view violate visit volunteer vote wait wake walk wander want warn wash waste watch weaken wear weigh welcome whisper widen win wish wonder work worry wrap write yield".split(
    " ",
  ),
);

const NON_VERB_WORDS = new Set(
  "i you he she it we they me him her us them my your his her our their its a an the this that these those some any many much few little several all both each every no none one two three four five six seven eight nine ten in on at to for of with from by about into onto over under near between among through during before after until since while when where why how what which who whom whose and or but so yet nor because although though despite unless if very quite too really just already always often usually sometimes never seldom rarely still also even only almost enough well fast hard late early soon now today yesterday tomorrow here there away home library book books student students teacher teachers school room house city town friend friends family child children people person man woman day days week weeks month months year years morning afternoon evening night water food money time work way thing things idea ideas card cards problem problems happy sad good bad big small tall short long high low new old young easy hard quiet loud clean dirty hot cold warm cool dark bright full empty ready tired sick hungry thirsty busy free rich poor strong weak nice kind useful helpful important interesting boring amazing exciting".split(
    " ",
  ),
);

const NON_IMPERATIVE_STARTERS = new Set(
  "i you he she it we they this that these those there here everyone someone anyone nobody everybody somebody anybody nothing everything something the a an my your his her our their its some any many much few several all both each every no in on at to for of with from by about into over under near between through during before after until since while when where why how what which who whom whose and or but so yet because although though despite unless if very quite too really today yesterday tomorrow now".split(
    " ",
  ),
);

const FUNCTION_COLLOC_WORDS = new Set(
  "a an the to of in on at for by with from and or as into onto up out off down over".split(" "),
);

function normalizeInputText(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐‑–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function stripOuterQuotes(s: string): string {
  return s.replace(/["')\]]+$/g, "").trim();
}

function tokenizeWords(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z']/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^'+|'+$/g, ""))
    .filter(Boolean);
}

function isCleanEnglishToken(token: string): boolean {
  const letters = token.replace(/'/g, "");
  if (!letters) return false;
  if (letters.length === 1) return letters === "i" || letters === "a";
  if (/(.)\1\1/.test(letters)) return false;
  if (letters.length >= 4 && !/[aeiouy]/.test(letters)) return false;
  return true;
}

function isBaseOrPresentVerb(token: string): boolean {
  if (AUX_AND_MODALS.has(token)) return true;
  if (COMMON_BASE_VERBS.has(token)) return true;
  if (token.endsWith("ies") && token.length > 4) {
    const stem = `${token.slice(0, -3)}y`;
    if (COMMON_BASE_VERBS.has(stem)) return true;
  }
  if (token.endsWith("es") && token.length > 3) {
    if (COMMON_BASE_VERBS.has(token.slice(0, -2)) || COMMON_BASE_VERBS.has(token.slice(0, -1))) return true;
  }
  if (token.endsWith("s") && token.length > 2) {
    if (COMMON_BASE_VERBS.has(token.slice(0, -1))) return true;
  }
  if (/(?:ize|izes|ise|ises|ify|ifies)$/.test(token)) return true;
  return false;
}

function isPastTenseToken(token: string): boolean {
  if (token === "did" || token === "didn't" || token === "was" || token === "were" || token === "wasn't" || token === "weren't" || token === "had" || token === "hadn't") {
    return true;
  }
  if (IRREG_PAST_SET.has(token)) return true;
  if (/^[a-z]{3,}ed$/.test(token) && !NON_PASSIVE_ADJ.has(token) && !["bed", "red", "shed", "fed", "led", "wed", "sled", "speed", "seed", "need", "feed", "weed", "bleed", "breed", "hundred"].includes(token)) {
    return true;
  }
  return false;
}

function isVerbAfterPronoun(tokens: string[], idx: number): boolean {
  if (idx <= 0) return false;
  const prev = tokens[idx - 1];
  const tok = tokens[idx];
  const pronouns = new Set(["i", "you", "we", "they", "he", "she", "it"]);
  const advs = new Set(["always", "often", "usually", "sometimes", "never", "rarely", "seldom", "still", "also", "really", "just"]);
  const hasPronounBefore = pronouns.has(prev) || (idx >= 2 && pronouns.has(tokens[idx - 2]) && advs.has(prev));
  if (!hasPronounBefore) return false;
  if (NON_VERB_WORDS.has(tok) || /(?:ly|ful|less|ness|ment|tion|sion|ity|ous|ive|able|ible|ing)$/.test(tok)) return false;
  return tok.length >= 2 && !tok.includes("'");
}

const STRICT_DETERMINERS = new Set(
  "the a an my your his her our their its every each no".split(" "),
);

const PLURAL_SUBJECT_WORDS = new Set(
  "people children men women feet teeth mice police we they you i these those many several both all some".split(
    " ",
  ),
);

function isNounInsideDetPhrase(tokens: string[], idx: number): boolean {
  if (idx <= 0) return false;
  const prev = tokens[idx - 1];
  const tok = tokens[idx];
  if (STRICT_DETERMINERS.has(prev)) return true;
  if (idx >= 2 && STRICT_DETERMINERS.has(tokens[idx - 2])) {
    const isInflectedOrAux =
      AUX_AND_MODALS.has(tok) || isPastTenseToken(tok) || tok.endsWith("s");
    const prevIsPluralSubject = prev.endsWith("s") || PLURAL_SUBJECT_WORDS.has(prev);
    if (!isInflectedOrAux && !prevIsPluralSubject) return true;
  }
  return false;
}

function hasFiniteVerb(clause: string): boolean {
  const tokens = tokenizeWords(clause);
  for (let i = 0; i < tokens.length; i++) {
    if (i > 0 && tokens[i - 1] === "to") continue;
    if (isNounInsideDetPhrase(tokens, i)) continue;
    const t = tokens[i];
    if (isBaseOrPresentVerb(t) || isPastTenseToken(t) || isVerbAfterPronoun(tokens, i)) {
      return true;
    }
  }
  return false;
}

function countFiniteVerbPhrases(clause: string): number {
  const tokens = tokenizeWords(clause);
  let count = 0;
  for (let i = 0; i < tokens.length; i++) {
    const prev = i > 0 ? tokens[i - 1] : "";
    const prev2 = i > 1 ? tokens[i - 2] : "";
    if (prev === "to") continue;
    if (isNounInsideDetPhrase(tokens, i)) continue;
    if (AUX_AND_MODALS.has(prev)) continue;
    if (["not", "n't", "always", "never", "already", "just", "often", "still"].includes(prev) && AUX_AND_MODALS.has(prev2)) {
      continue;
    }
    const t = tokens[i];
    if (isBaseOrPresentVerb(t) || isPastTenseToken(t) || isVerbAfterPronoun(tokens, i)) {
      count++;
    }
  }
  return count;
}

function hasPastVerbOrMarker(sentence: string): boolean {
  const tokens = tokenizeWords(sentence);
  if (tokens.some(isPastTenseToken)) return true;
  const hasPastMarker =
    /\byesterday\b|\blast\s+(?:night|week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday|summer|winter|spring|autumn)\b|\bago\b/i.test(
      sentence,
    );
  return hasPastMarker && tokens.some((t) => INVARIANT_PAST_VERBS.has(t));
}

function hasBeGoingToVerb(sentence: string): boolean {
  const m = sentence.match(
    /\b(?:am|is|are|'m|'re|'s)\s+(?:not\s+)?going\s+to\s+([a-z]+)\b/i,
  );
  if (!m) return false;
  const nextWord = m[1].toLowerCase();
  return isBaseOrPresentVerb(nextWord) && !["the", "a", "an", "my", "our", "your", "his", "her", "their", "school", "work", "bed", "town", "sleep", "church", "hospital", "college", "university", "market", "library"].includes(nextWord);
}

function hasRealContinuous(sentence: string): boolean {
  if (hasBeGoingToVerb(sentence)) return false;
  const m = sentence.match(
    /\b(?:am|is|are|was|were|isn't|aren't|wasn't|weren't|'m|'re|'s)\s+(?:not\s+|always\s+|still\s+|just\s+|now\s+|currently\s+)?([a-z]+ing)\b/i,
  );
  if (!m) return false;
  return !NON_CONTINUOUS_ING.has(m[1].toLowerCase());
}

function hasRealPassive(sentence: string): boolean {
  const m = sentence.match(
    new RegExp(
      `\\b(?:is|are|was|were|be|been|being|isn't|aren't|wasn't|weren't)\\s+(?:not\\s+|often\\s+|usually\\s+|always\\s+|already\\s+|widely\\s+|carefully\\s+|recently\\s+|easily\\s+)?([a-z]{3,}ed|${Array.from(PAST_PARTICIPLE_SET).join("|")})\\b`,
      "i",
    ),
  );
  if (!m) return false;
  return !NON_PASSIVE_ADJ.has(m[1].toLowerCase());
}

function hasRealPerfect(sentence: string): boolean {
  const m = sentence.match(
    new RegExp(
      `\\b(?:have|has|had|haven't|hasn't|hadn't|'ve|'d)\\s+(?:just\\s+|already\\s+|never\\s+|ever\\s+|always\\s+|often\\s+|recently\\s+|not\\s+|yet\\s+|still\\s+)?([a-z]{3,}ed|${Array.from(PAST_PARTICIPLE_SET).join("|")})\\b`,
      "i",
    ),
  );
  if (!m) return false;
  const p = m[1].toLowerCase();
  return !["fried", "boiled", "baked", "roasted", "cooked", "grilled", "red", "limited"].includes(p);
}

function hasGeneralRelativeClause(sentence: string): boolean {
  if (/,\s*(?:which|who|whom|whose|where)\b/i.test(sentence)) return true;
  const match = sentence.match(
    /\b([a-z]+)\s+(who|whom|whose|which|that|where)\s+([a-z']+(?:\s+[a-z']+){0,4})/i,
  );
  if (!match) return false;
  const before = match[1].toLowerCase();
  const relWord = match[2].toLowerCase();
  if (relWord === "that") {
    const complementVerbs = new Set(
      "say says said tell tells told think thinks thought know knows knew believe believes believed feel feels felt hope hopes hoped wish wishes wished agree agrees agreed decide decides decided hear hears heard see sees saw find finds found learn learns learned show shows showed suggest suggests suggested prove proves proved mean means meant notice notices noticed realize realizes realized remember remembers remembered forget forgets forgot suppose supposes supposed guess guesses guessed expect expects expected assume assumes assumed ensure ensures ensured so such".split(
        " ",
      ),
    );
    if (complementVerbs.has(before)) return false;
    if (["is", "are", "was", "were", "am", "be"].includes(before)) return false;
  }
  const indirectQuestionVerbs = new Set(
    "ask asks asked wonder wonders wondered know knows knew tell tells told see sees saw show shows showed understand understands understood explain explains explained".split(
      " ",
    ),
  );
  if (indirectQuestionVerbs.has(before)) return false;
  return !NON_IMPERATIVE_STARTERS.has(before) || before === "one" || before === "someone" || before === "anyone" || before === "everyone" || before === "something" || before === "anything" || before === "everything";
}

function hasComparativeStructure(sentence: string): boolean {
  if (/\b(?:more|less)\s+[a-z]+\s+than\b/i.test(sentence)) return true;
  if (/\bworse\s+than\b/i.test(sentence)) return true;
  const erMatch = sentence.match(/\b([a-z]{2,}er)\s+than\b/i);
  if (erMatch && !["other", "rather", "whether", "either", "neither", "mother", "father", "brother", "sister", "water", "paper", "letter", "order", "number"].includes(erMatch[1].toLowerCase())) {
    return true;
  }
  if (
    /\bthe\s+(?:most|least|best|worst|biggest|smallest|fastest|slowest|tallest|shortest|longest|oldest|youngest|newest|cheapest|nearest|closest|highest|lowest|warmest|coldest|hottest|darkest|brightest|cleanest|heaviest|lightest|strongest|weakest|earliest|latest|hardest|easiest|happiest|saddest|richest|poorest|loudest|quietest|widest|narrowest|deepest|[a-z]{3,}iest)\b/i.test(
      sentence,
    )
  ) {
    return true;
  }
  return /\bas\s+(?!soon\s+as\b|well\s+as\b|far\s+as\b|much\s+as\b|long\s+as\b)[a-z]+\s+as\b/i.test(sentence);
}

function isTemporalSinceOnly(sentence: string): boolean {
  if (/\b(?:because|so that|in order to|therefore|as a result)\b/i.test(sentence)) return false;
  if (/^\s*since\b/i.test(sentence)) return false;
  return /\bsince\s+(?:\d{4}|yesterday|last\s+\w+|then|childhood|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|\d+\s+(?:days|weeks|months|years)\s+ago)\b/i.test(
    sentence,
  );
}

function looksLikeImperative(sentence: string): boolean {
  const tokens = tokenizeWords(sentence);
  if (tokens.length === 0) return false;
  if (/^(?:please|don't|do not|never|always|let's|let us)\b/i.test(sentence)) {
    const rest = tokens.slice(tokens[0] === "do" && tokens[1] === "not" ? 2 : 1);
    return rest.length >= 2 && isBaseOrPresentVerb(rest[0]);
  }
  const first = tokens[0];
  if (NON_IMPERATIVE_STARTERS.has(first)) return false;
  if (first.endsWith("ing") || isPastTenseToken(first)) return false;
  if (first.endsWith("s") && !["pass", "press", "discuss", "express", "guess", "bless", "dress", "cross", "miss", "focus", "stress", "possess", "assess"].includes(first)) {
    return false;
  }
  if (!isBaseOrPresentVerb(first)) return false;
  // Reject "Water helps plants..." where word 2 is a 3sg/aux verb showing word 1 is a noun subject.
  if (tokens.length >= 2) {
    const second = tokens[1];
    if (["is", "are", "was", "were", "has", "have", "had", "does", "did", "will", "can", "could", "should", "must", "may", "might"].includes(second)) {
      return false;
    }
    if (second.endsWith("s") && isBaseOrPresentVerb(second)) return false;
  }
  return true;
}

function splitTwoClauses(sentence: string, conjRegex: RegExp): [string, string] | null {
  const trimmed = stripOuterQuotes(sentence).replace(/[.!?]+$/, "").trim();
  const startsWithConj = new RegExp(`^${conjRegex.source}`, "i").test(trimmed);
  if (startsWithConj) {
    const commaIdx = trimmed.indexOf(",");
    if (commaIdx > 0) {
      return [trimmed.slice(0, commaIdx).trim(), trimmed.slice(commaIdx + 1).trim()];
    }
    const thenMatch = trimmed.match(/\bthen\b/i);
    if (thenMatch && thenMatch.index !== undefined) {
      return [trimmed.slice(0, thenMatch.index).trim(), trimmed.slice(thenMatch.index + 4).trim()];
    }
    // Also handle comma-omitted "If it rains I will stay home"
    const subStart = trimmed.replace(new RegExp(`^${conjRegex.source}\\s*`, "i"), "");
    const secondClauseMatch = subStart.match(
      /\s+(?:I|you|he|she|it|we|they|there)\s+(?:will|won't|would|wouldn't|can|can't|could|couldn't|should|shouldn't|may|might|must|am|is|are|was|were|have|has|had|do|does|did)\b/i,
    );
    if (secondClauseMatch && secondClauseMatch.index !== undefined && secondClauseMatch.index > 3) {
      return [
        trimmed.slice(0, trimmed.length - subStart.length + secondClauseMatch.index).trim(),
        subStart.slice(secondClauseMatch.index).trim(),
      ];
    }
    return null;
  }
  const midMatch = trimmed.match(conjRegex);
  if (!midMatch || midMatch.index === undefined || midMatch.index < 2) return null;
  return [
    trimmed.slice(0, midMatch.index).trim(),
    trimmed.slice(midMatch.index + midMatch[0].length).trim(),
  ];
}

interface ClauseSplitOptions {
  allowNounPhraseAfter?: boolean;
  allowNounPhraseBefore?: boolean;
}

function hasTwoValidClauses(
  sentence: string,
  conjRegex: RegExp,
  opts: ClauseSplitOptions = {},
): boolean {
  const pair = splitTwoClauses(sentence, conjRegex);
  if (!pair) return false;
  const [first, second] = pair;
  const w1 = tokenizeWords(first);
  const w2 = tokenizeWords(second);
  if (w1.length < 2 || w2.length < 1) return false;
  const ok1 = opts.allowNounPhraseBefore ? w1.length >= 1 : hasFiniteVerb(first);
  const ok2 = opts.allowNounPhraseAfter ? w2.length >= 1 : w2.length >= 2 && hasFiniteVerb(second);
  return ok1 && ok2;
}

function checkYesNoInversion(sentence: string): boolean {
  const m = sentence.match(
    /^(Do|Does|Did|Don't|Doesn't|Didn't|Am|Is|Are|Was|Were|Isn't|Aren't|Wasn't|Weren't|Have|Has|Had|Haven't|Hasn't|Hadn't)\b/i,
  );
  if (!m) return false;
  const aux = m[1].toLowerCase();
  const restTokens = tokenizeWords(sentence.slice(m[0].length));
  if (restTokens.length < 3) return false;
  if (/^(?:do|does|did|don't|doesn't|didn't)$/.test(aux)) {
    const predicateStart = ["the", "a", "an", "my", "your", "his", "her", "our", "their", "this", "that", "these", "those"].includes(restTokens[0]) ? 2 : 1;
    return hasFiniteVerb(restTokens.slice(predicateStart).join(" "));
  }
  return true;
}

function checkModalQuestionStructure(sentence: string): boolean {
  const m = sentence.match(
    /^(Can|Could|Would|Will|Shall|Should|May|Might|Must|Can't|Couldn't|Wouldn't|Won't|Shouldn't)\b/i,
  );
  if (!m) return false;
  const rest = sentence.slice(m[0].length).trim();
  const restTokens = tokenizeWords(rest);
  if (restTokens.length < 3) return false;
  const first = restTokens[0];
  const validSubjectStart =
    ["i", "you", "we", "they", "he", "she", "it", "there", "someone", "anyone", "everyone", "nobody", "the", "a", "an", "my", "your", "his", "her", "our", "their", "this", "that", "these", "those"].includes(first) ||
    !isBaseOrPresentVerb(first);
  if (!validSubjectStart) return false;
  const subjEnd = ["the", "a", "an", "my", "your", "his", "her", "our", "their", "this", "that", "these", "those"].includes(first) ? 2 : 1;
  return hasFiniteVerb(restTokens.slice(subjEnd).join(" "));
}

function checkWhQuestionStructure(sentence: string): boolean {
  const m = sentence.match(/^(What|Which|Who|Whom|Whose|When|Where|Why|How)\b/i);
  if (!m) return false;
  const wh = m[1].toLowerCase();
  const restTokens = tokenizeWords(sentence.slice(m[0].length));
  if (restTokens.length < 2) return false;

  const isSubjectWh = wh === "who" || wh === "what" || wh === "which" || wh === "whose";
  const isHowQuantifier = wh === "how" && (restTokens[0] === "many" || restTokens[0] === "much");
  if (!isSubjectWh && !isHowQuantifier) {
    // Where/When/Why/How require auxiliary before subject pronoun or determiner+noun.
    if (["i", "you", "he", "she", "it", "we", "they"].includes(restTokens[0])) return false;
    if (["the", "a", "an", "my", "your", "his", "her", "our", "their"].includes(restTokens[0])) return false;
    return restTokens.some((t) => AUX_AND_MODALS.has(t)) && hasFiniteVerb(restTokens.join(" "));
  }
  if ((wh === "what" || wh === "which" || wh === "whose") && ["the", "a", "an", "my", "your", "his", "her", "our", "their"].includes(restTokens[0])) {
    return false;
  }
  if (["i", "you", "he", "she", "it", "we", "they"].includes(restTokens[0])) return false;
  const doModalIdx = restTokens.findIndex((t) =>
    ["do", "does", "did", "don't", "doesn't", "didn't", "can", "could", "will", "would", "shall", "should", "may", "might", "must"].includes(t),
  );
  if (doModalIdx >= 0) {
    const afterSubj = restTokens.slice(doModalIdx + 2);
    return afterSubj.length >= 1 && hasFiniteVerb(afterSubj.join(" "));
  }
  return hasFiniteVerb(restTokens.join(" "));
}

function checkThereBeStructure(sentence: string): boolean {
  if (/\b(?:over|right|up|down|out)\s+there\b/i.test(sentence)) return false;
  const m = sentence.match(
    /\bthere\s+(?:is|isn't|are|aren't|was|wasn't|were|weren't|'s|will\s+be|won't\s+be|might\s+be|may\s+be|can\s+be|must\s+be|should\s+be|has\s+been|have\s+been|used\s+to\s+be)\s+(.+)/i,
  );
  if (!m) return false;
  return tokenizeWords(m[1]).length >= 2;
}

function checkRelativeStructure(sentence: string): boolean {
  if (!hasGeneralRelativeClause(sentence)) return false;
  return countFiniteVerbPhrases(sentence) >= 2;
}

function startsWithClauseSubject(sentence: string, verbRegex: RegExp): boolean {
  const m = sentence.match(verbRegex);
  if (!m || m.index === undefined) return false;
  const before = sentence.slice(0, m.index).trim();
  return tokenizeWords(before).length >= 1;
}

function detectSentenceGrammar(sentence: string): GrammarCategoryId {
  const base = classifyDailyGrammar(sentence).id;
  const cleanText = stripOuterQuotes(sentence);

  if (cleanText.endsWith("?")) {
    if (base === "wh_question" && checkWhQuestionStructure(cleanText)) return "wh_question";
    if (base === "modal_question" && checkModalQuestionStructure(cleanText)) return "modal_question";
    if (checkYesNoInversion(cleanText)) return "yesno_question";
    // Non-inverted pseudo-question (e.g. "I go to the library?") falls back out of question bucket.
    return detectSentenceGrammar(cleanText.replace(/\?+$/, "."));
  }

  if (base === "conditional") return "conditional";
  if (base === "concession") return "concession";
  if (base === "cause_purpose" && !isTemporalSinceOnly(cleanText)) return "cause_purpose";

  if (
    /\b(?:when|while|as soon as|until|before|after)\b/i.test(cleanText) &&
    hasTwoValidClauses(cleanText, /\b(?:when|while|as soon as|until|before|after)\b/i)
  ) {
    return "time_clause";
  }

  if (checkRelativeStructure(cleanText)) return "relative";
  if (checkThereBeStructure(cleanText)) return "there_be";
  if (hasRealPassive(cleanText)) return "passive";
  if (hasRealPerfect(cleanText)) return "perfect";
  if (hasRealContinuous(cleanText)) return "continuous";
  if (base === "future_modal" || hasBeGoingToVerb(cleanText)) return "future_modal";
  if (hasComparativeStructure(cleanText)) return "comparative";
  if (looksLikeImperative(cleanText)) return "imperative";

  if (hasPastVerbOrMarker(cleanText)) {
    const tokens = tokenizeWords(cleanText);
    if (tokens.some(isPastTenseToken) || (tokens.some((t) => INVARIANT_PAST_VERBS.has(t)) && hasPastVerbOrMarker(cleanText))) {
      return "past_simple";
    }
  }
  return "present_simple";
}

function validateFrameStructure(
  sentence: string,
  frameId: GrammarCategoryId,
  detectedId: GrammarCategoryId,
): { ok: boolean; reason?: string } {
  const cleanText = stripOuterQuotes(sentence);

  switch (frameId) {
    case "wh_question":
      if (!cleanText.endsWith("?") || !checkWhQuestionStructure(cleanText)) {
        return { ok: false, reason: "Câu hỏi Wh- cần từ để hỏi (What/Why/Where/Who/How...) + trợ động từ (hoặc chủ ngữ Who/Which) + động từ và kết thúc bằng (?)." };
      }
      return detectedId === "wh_question" ? { ok: true } : { ok: false };

    case "yesno_question":
      if (!cleanText.endsWith("?") || !checkYesNoInversion(cleanText)) {
        return { ok: false, reason: "Câu hỏi Yes/No cần đảo Do/Does/Did, Am/Is/Are hoặc Have/Has lên đầu câu trước chủ ngữ và kết thúc bằng (?)." };
      }
      return detectedId === "yesno_question" ? { ok: true } : { ok: false };

    case "modal_question":
      if (!cleanText.endsWith("?") || !checkModalQuestionStructure(cleanText)) {
        return { ok: false, reason: "Câu hỏi Modal cần đảo Can/Could/Would/Should/May + chủ ngữ + động từ nguyên mẫu và kết thúc bằng (?)." };
      }
      return detectedId === "modal_question" ? { ok: true } : { ok: false };

    case "conditional":
      if (cleanText.endsWith("?")) return { ok: false };
      if (!/\b(?:if|unless|provided that|supposing)\b/i.test(cleanText)) return { ok: false };
      if (!hasTwoValidClauses(cleanText, /\b(?:if|unless|provided that|supposing)\b/i)) {
        return { ok: false, reason: "Câu điều kiện cần đủ 2 vế (mệnh đề If/Unless + mệnh đề kết quả có động từ)." };
      }
      return { ok: true };

    case "concession": {
      if (cleanText.endsWith("?")) return { ok: false };
      if (!/\b(?:although|even though|though|despite|in spite of|whereas)\b/i.test(cleanText)) return { ok: false };
      const usesNounPrep = /\b(?:despite|in spite of)\b/i.test(cleanText);
      if (usesNounPrep) {
        const startsPrep = /^\s*(?:despite|in spite of)\b/i.test(cleanText);
        const ok = startsPrep
          ? hasTwoValidClauses(cleanText, /\b(?:despite|in spite of)\b/i, { allowNounPhraseBefore: true })
          : hasTwoValidClauses(cleanText, /\b(?:despite|in spite of)\b/i, { allowNounPhraseAfter: true });
        return ok
          ? { ok: true }
          : { ok: false, reason: "Cấu trúc Despite / In spite of cần đi kèm mệnh đề chính có chủ ngữ và động từ." };
      }
      const trailingThough = /,\s*though[.!]?$/i.test(cleanText) && hasFiniteVerb(cleanText);
      if (!trailingThough && !hasTwoValidClauses(cleanText, /\b(?:although|even though|though|whereas)\b/i)) {
        return { ok: false, reason: "Câu nhượng bộ cần đủ 2 vế trái ngược nhau có động từ." };
      }
      return { ok: true };
    }

    case "cause_purpose": {
      if (cleanText.endsWith("?")) return { ok: false };
      if (isTemporalSinceOnly(cleanText)) {
        return { ok: false, reason: "Từ «since» ở đây đang mang nghĩa mốc thời gian, chưa diễn đạt nguyên nhân — hãy thử dùng because / so that / in order to." };
      }
      if (/^\s*(?:because|since|so that)\b/i.test(cleanText)) {
        if (!hasTwoValidClauses(cleanText, /^\s*(?:because|since|so that)\b/i)) {
          return { ok: false, reason: "Câu nêu lý do/mục đích cần đủ 2 vế (vế nguyên nhân/mục đích + vế kết quả)." };
        }
        return { ok: true };
      }
      if (/^\s*in order to\b/i.test(cleanText)) {
        const comma = cleanText.indexOf(",");
        const purposeVerbOk =
          comma > 0 &&
          tokenizeWords(cleanText.slice(0, comma).replace(/^\s*in order to\b/i, "")).some(isBaseOrPresentVerb);
        if (comma < 0 || !purposeVerbOk || !hasFiniteVerb(cleanText.slice(comma + 1))) {
          return { ok: false, reason: "Cụm «In order to ...» ở đầu câu cần động từ nguyên mẫu và mệnh đề chính phía sau dấu phẩy." };
        }
        return { ok: true };
      }
      if (/\b(?:because|since|so that|therefore|as a result)\b/i.test(cleanText)) {
        return hasTwoValidClauses(cleanText, /\b(?:because|since|so that|therefore|as a result)\b/i)
          ? { ok: true }
          : { ok: false, reason: "Hãy hoàn thiện đủ cả hai vế hành động và lý do/kết quả." };
      }
      if (/\bin order to\b/i.test(cleanText)) {
        const idx = cleanText.toLowerCase().indexOf("in order to");
        const before = cleanText.slice(0, idx);
        const after = cleanText.slice(idx + "in order to".length);
        const afterTokens = tokenizeWords(after);
        return hasFiniteVerb(before) && afterTokens.some(isBaseOrPresentVerb)
          ? { ok: true }
          : { ok: false, reason: "Sau «in order to» cần có động từ chỉ mục đích." };
      }
      if (/\b(?:so|such)\s+.+\s+that\b/i.test(cleanText)) {
        return hasTwoValidClauses(cleanText, /\bthat\b/i)
          ? { ok: true }
          : { ok: false, reason: "Cấu trúc so/such ... that cần đủ mệnh đề kết quả sau «that»." };
      }
      return { ok: false };
    }

    case "time_clause":
      if (cleanText.endsWith("?")) return { ok: false };
      if (!/\b(?:when|while|as soon as|until|before|after)\b/i.test(cleanText)) return { ok: false };
      if (!hasTwoValidClauses(cleanText, /\b(?:when|while|as soon as|until|before|after)\b/i)) {
        return { ok: false, reason: "Mệnh đề thời gian cần đủ 2 vế có động từ (vế thời gian + vế chính)." };
      }
      return detectedId === "time_clause" ? { ok: true } : { ok: false };

    case "relative":
      if (cleanText.endsWith("?")) return { ok: false };
      if (!checkRelativeStructure(cleanText)) {
        return { ok: false, reason: "Mệnh đề quan hệ cần đại từ who/which/that/where nối sau danh từ và có đủ động từ cho cả vế chính lẫn vế phụ." };
      }
      return detectedId === "relative" ? { ok: true } : { ok: false };

    case "there_be":
      if (cleanText.endsWith("?")) return { ok: false };
      if (!checkThereBeStructure(cleanText)) {
        return { ok: false, reason: "Cấu trúc There is/are cần đặt «There is / are / was / were» làm chủ ngữ giả mở đầu và có cụm danh từ theo sau." };
      }
      return detectedId === "there_be" ? { ok: true } : { ok: false };

    case "passive":
      if (cleanText.endsWith("?")) return { ok: false };
      if (!hasRealPassive(cleanText) || !startsWithClauseSubject(cleanText, /\b(?:is|are|was|were|be|been|being|isn't|aren't|wasn't|weren't)\b/i)) {
        return { ok: false, reason: "Câu bị động cần chủ ngữ đứng trước be (am/is/are/was/were) + phân từ II (V3/V-ed)." };
      }
      return detectedId === "passive" ? { ok: true } : { ok: false };

    case "perfect":
      if (cleanText.endsWith("?")) return { ok: false };
      if (!hasRealPerfect(cleanText) || !startsWithClauseSubject(cleanText, /\b(?:have|has|had|haven't|hasn't|hadn't|'ve|'d)\b/i)) {
        return { ok: false, reason: "Thì hoàn thành cần chủ ngữ + have/has/had + phân từ II (V3/V-ed)." };
      }
      return detectedId === "perfect" ? { ok: true } : { ok: false };

    case "continuous":
      if (cleanText.endsWith("?")) return { ok: false };
      if (!hasRealContinuous(cleanText) || !startsWithClauseSubject(cleanText, /\b(?:am|is|are|was|were|isn't|aren't|wasn't|weren't|'m|'re|'s)\b/i)) {
        return { ok: false, reason: "Thì tiếp diễn cần chủ ngữ + am/is/are/was/were + động từ V-ing (tránh nhầm với tính từ đuôi -ing hoặc cấu trúc tương lai going to + V)." };
      }
      return detectedId === "continuous" ? { ok: true } : { ok: false };

    case "future_modal": {
      if (cleanText.endsWith("?")) return { ok: false };
      const modalMatch = cleanText.match(
        /\b(?:will|won't|'ll|shall|can|cannot|can't|could|couldn't|may|might|must|mustn't|should|shouldn't|would|wouldn't)\b/i,
      );
      if (modalMatch && modalMatch.index !== undefined) {
        const before = cleanText.slice(0, modalMatch.index);
        const after = cleanText.slice(modalMatch.index + modalMatch[0].length);
        if (tokenizeWords(before).length < 1 || !hasFiniteVerb(after)) {
          return { ok: false, reason: "Cấu trúc Tương lai / Khuyết thiếu cần chủ ngữ ở trước và động từ nguyên mẫu ở sau (không bỏ trống chủ ngữ)." };
        }
        return detectedId === "future_modal" ? { ok: true } : { ok: false };
      }
      if (hasBeGoingToVerb(cleanText) && startsWithClauseSubject(cleanText, /\b(?:am|is|are|'m|'re|'s)\s+(?:not\s+)?going\s+to\b/i)) {
        return { ok: true };
      }
      return { ok: false, reason: "Hãy dùng will / be going to + V hoặc động từ khuyết thiếu (can, should, must, may, might) kèm chủ ngữ rõ ràng." };
    }

    case "comparative":
      if (cleanText.endsWith("?")) return { ok: false };
      if (!hasComparativeStructure(cleanText) || !hasFiniteVerb(cleanText)) {
        return { ok: false, reason: "Câu so sánh cần chủ ngữ, động từ và cấu trúc so sánh hợp lệ (more/-er ... than, the most/-est, hoặc as ... as)." };
      }
      return detectedId === "comparative" || detectedId === "future_modal" || detectedId === "there_be" ? { ok: true } : { ok: false };

    case "imperative":
      if (cleanText.endsWith("?")) return { ok: false };
      if (!looksLikeImperative(cleanText)) {
        return { ok: false, reason: "Câu mệnh lệnh bắt đầu bằng động từ nguyên mẫu (hoặc Please / Don't / Let's), không đặt chủ ngữ I/You/The... ở đầu câu." };
      }
      return detectedId === "imperative" ? { ok: true } : { ok: false };

    case "past_simple": {
      if (cleanText.endsWith("?")) return { ok: false };
      if (detectedId !== "past_simple") return { ok: false };
      const tokens = tokenizeWords(cleanText);
      if (tokens.length === 0 || isPastTenseToken(tokens[0])) {
        return { ok: false, reason: "Thì quá khứ đơn cần chủ ngữ đứng trước động từ quá khứ (V-ed / V2)." };
      }
      if (!hasPastVerbOrMarker(cleanText)) {
        return { ok: false, reason: "Thì quá khứ đơn cần động từ chia ở quá khứ (V-ed hoặc dạng bất quy tắc), không giữ động từ ở hiện tại." };
      }
      return { ok: true };
    }

    case "present_simple":
      if (cleanText.endsWith("?")) return { ok: false };
      if (detectedId !== "present_simple") return { ok: false };
      if (!hasFiniteVerb(cleanText)) {
        return { ok: false, reason: "Câu thì hiện tại đơn cần có ít nhất một động từ chia ở hiện tại (am/is/are hoặc động từ thường)." };
      }
      return { ok: true };
  }
}

/** Return the frame specification for one of the 17 grammar categories. */
export function getFrameSpec(id: GrammarCategoryId): GrammarFrameSpec {
  return FRAME_BY_ID.get(id) ?? GRAMMAR_FRAME_SPECS[0];
}

/** Deterministically pick a grammar frame ID from a seed, optionally excluding the current one. */
export function pickRandomFrameId(seed: number, excludeId?: GrammarCategoryId): GrammarCategoryId {
  const pool = excludeId
    ? GRAMMAR_FRAME_SPECS.filter((f) => f.id !== excludeId)
    : GRAMMAR_FRAME_SPECS;
  const idx = hashSeed(String(seed)) % pool.length;
  return pool[idx].id;
}

/** Build a UI/evaluator WordCue from an atlas index reference and optional full Entry. */
export function buildWordCueFromEntry(
  ref: WordRef,
  entry: Entry | undefined,
  role: "new" | "old",
): WordCue {
  const collocations = (entry?.col ?? [])
    .map((raw) => splitPair(raw))
    .filter((pair) => pair.en.length > 0)
    .map((pair) => ({ en: pair.en, vi: pair.zh }));

  const seenFamily = new Set<string>();
  const family: string[] = [];
  for (const rawFam of entry?.fam ?? []) {
    const cleaned = rawFam.replace(/\s*\([^)]*\)\s*$/g, "").trim();
    const key = cleaned.toLowerCase();
    if (cleaned && !seenFamily.has(key)) {
      seenFamily.add(key);
      family.push(cleaned);
    }
  }

  const posFromRef = ref.pos.join(" ").trim();
  const posFromEntry = entry
    ? Array.from(new Set(entry.senses.map((s) => s.pos.trim()).filter(Boolean))).join(" ")
    : "";

  return {
    id: ref.id,
    word: ref.word,
    ipa: ref.ipa || entry?.uk || entry?.us || "",
    pos: posFromRef || posFromEntry,
    zh: ref.zh || entry?.senses[0]?.zh || "",
    collocations,
    family,
    exampleEn: entry?.ex[0]?.en,
    role,
  };
}

/** Select 1-2 unseen words (respecting startLevel fallback) and 1-2 learned/due words for sentence drilling. */
export async function selectDrillTargets(
  atlas: Atlas,
  progress: Progress,
  settings: Settings,
  frameId: GrammarCategoryId,
  seed: number,
): Promise<SentenceDrillPrompt> {
  const now = Date.now();
  const mixedSeed = hashSeed(`${seed}:${frameId}`);

  const learnedScored: { ref: WordRef; isDue: boolean; dueAt: number; recentAt: number }[] = [];
  for (const w of atlas.words) {
    const card = progress.cards[w.id];
    const mem = progress.atlasMemory[w.id];
    if (!card && !(mem && mem.reps > 0)) continue;
    const cardDue = card ? card.due : Infinity;
    const memDue = mem ? mem.due : Infinity;
    const dueAt = Math.min(cardDue, memDue);
    const recentAt = Math.max(card?.last ?? card?.seen ?? 0, mem?.last ?? 0);
    learnedScored.push({
      ref: w,
      isDue: dueAt <= now,
      dueAt,
      recentAt,
    });
  }

  learnedScored.sort((a, b) => {
    if (a.isDue !== b.isDue) return a.isDue ? -1 : 1;
    if (a.isDue && b.isDue && a.dueAt !== b.dueAt) return a.dueAt - b.dueAt;
    return b.recentAt - a.recentAt;
  });

  const oldWindow = learnedScored.slice(0, 16).map((item) => item.ref);
  const oldRefs = oldWindow.length > 0 ? shuffle(oldWindow, mixedSeed + 17).slice(0, 1) : [];
  const chosenIds = new Set(oldRefs.map((r) => r.id));

  const collectUnseen = (minCefr: number): WordRef[] =>
    atlas.words.filter(
      (w) =>
        w.cefr >= minCefr &&
        !chosenIds.has(w.id) &&
        !progress.cards[w.id] &&
        !(progress.atlasMemory[w.id] && progress.atlasMemory[w.id].reps > 0),
    );

  let unseenPool = collectUnseen(settings.startLevel);
  if (unseenPool.length === 0) unseenPool = collectUnseen(0);

  const unseenWindow = unseenPool.slice(0, 60);
  const newRefs = unseenWindow.length > 0 ? shuffle(unseenWindow, mixedSeed).slice(0, 1) : [];

  const allRefs = [...oldRefs, ...newRefs];
  const entries = await Promise.all(
    allRefs.map((r) => atlas.entry(r.id).catch(() => undefined)),
  );
  const entryMap = new Map<string, Entry | undefined>();
  allRefs.forEach((r, idx) => {
    entryMap.set(r.id, entries[idx]);
  });

  const oldWords = oldRefs.map((r) => buildWordCueFromEntry(r, entryMap.get(r.id), "old"));
  const newWords = newRefs.map((r) => buildWordCueFromEntry(r, entryMap.get(r.id), "new"));

  return {
    frame: getFrameSpec(frameId),
    newWords,
    oldWords,
    hasOldPool: oldWords.length > 0,
  };
}

function matchCueWords(sentence: string, cues: readonly WordMatchCue[]): { matched: string[]; missing: string[] } {
  const matched: string[] = [];
  const missing: string[] = [];
  for (const cue of cues) {
    const familyTokens = cue.family.map((f) => f.replace(/\s*\([^)]*\)\s*$/g, "").trim()).filter(Boolean);
    const candidates = Array.from(new Set([cue.word, ...familyTokens].filter(Boolean)));
    const found = candidates.some((token) => headwordPattern(token).test(sentence));
    if (found) matched.push(cue.word);
    else missing.push(cue.word);
  }
  return { matched, missing };
}

function collocationRegex(rawPhrase: string): RegExp | null {
  const cleaned = normalize(rawPhrase).replace(/[.!?,;:()"]/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const tokenPattern = (tok: string): string => {
    if (tok === "someone" || tok === "sb") {
      return "(?:me|you|him|her|us|them|[a-z']+(?:\\s+[a-z']+)?)";
    }
    if (tok === "something" || tok === "sth") {
      return "[a-z']+(?:\\s+[a-z']+){0,3}";
    }
    if (tok === "one's") {
      return "(?:my|your|his|her|our|their|[a-z']+'s)";
    }
    if (FUNCTION_COLLOC_WORDS.has(tok)) {
      return `\\b${esc(tok)}\\b`;
    }
    return headwordPattern(tok).source;
  };

  if (cleaned.includes("...")) {
    const parts = cleaned
      .split(/\s*\.\.\.\s*/)
      .map((part) => part.trim().split(/\s+/).filter(Boolean).map(tokenPattern).join("\\s+"))
      .filter(Boolean);
    if (parts.length < 2) return null;
    return new RegExp(parts.join("\\s+.+?\\s+"), "i");
  }

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return null;
  return new RegExp(tokens.map(tokenPattern).join("\\s+"), "i");
}

function findCollocationsUsed(sentence: string, cues: readonly WordMatchCue[]): string[] {
  const normSentence = normalize(sentence).replace(/[.!?,;:()"]/g, " ").replace(/\s+/g, " ").trim();
  const used: string[] = [];
  const seen = new Set<string>();
  for (const cue of cues) {
    for (const col of cue.collocations) {
      const label = col.en.trim();
      const key = label.toLowerCase();
      if (!label || seen.has(key)) continue;
      const rx = collocationRegex(label);
      if (rx && rx.test(normSentence)) {
        seen.add(key);
        used.push(label);
      }
    }
  }
  return used;
}

function checkMechanics(sentence: string, frameId: GrammarCategoryId): { ok: boolean; notes: string[] } {
  const normalized = normalizeInputText(sentence);
  const notes: string[] = [];
  if (!normalized) {
    return { ok: false, notes: ["Bạn chưa nhập câu tiếng Anh nào."] };
  }

  const rawTokens = tokenizeWords(normalized);
  const cleanTokens = rawTokens.filter(isCleanEnglishToken);

  if (cleanTokens.length < 5) {
    notes.push(`Câu cần ít nhất 5 từ tiếng Anh hợp lệ (hiện có ${cleanTokens.length} từ).`);
  }

  const gibberishToken = rawTokens.find((t) => {
    const letters = t.replace(/'/g, "");
    return /(.)\1\1/.test(letters) || (letters.length >= 4 && !/[aeiouy]/.test(letters));
  });
  if (gibberishToken) {
    notes.push(`Phát hiện từ hoặc ký tự lặp bất thường («${gibberishToken}»).`);
  }

  let runLen = 1;
  let repeatedRunToken = "";
  for (let i = 1; i < rawTokens.length; i++) {
    if (rawTokens[i] === rawTokens[i - 1]) {
      runLen++;
      if (runLen >= 3) {
        repeatedRunToken = rawTokens[i];
        break;
      }
    } else {
      runLen = 1;
    }
  }
  if (repeatedRunToken) {
    notes.push(`Từ «${repeatedRunToken}» bị lặp liên tiếp 3 lần trở lên.`);
  } else if (cleanTokens.length >= 5 && new Set(cleanTokens).size < 3) {
    notes.push("Câu đang lặp lại quá ít từ vựng khác nhau; hãy viết một câu có nghĩa hoàn chỉnh.");
  }

  const punctMatch = normalized.match(/([.!?])(?:["')\]]*)$/);
  const isQuestionFrame = QUESTION_FRAMES.has(frameId);
  const endsWithQuestion = punctMatch?.[1] === "?";

  if (!punctMatch) {
    notes.push(
      isQuestionFrame
        ? "Câu hỏi cần kết thúc bằng dấu hỏi chấm (?)."
        : "Câu cần kết thúc bằng dấu chấm (.) hoặc dấu chấm than (!).",
    );
  } else if (isQuestionFrame && !endsWithQuestion) {
    notes.push("Khung câu hỏi bắt buộc kết thúc bằng dấu hỏi chấm (?).");
  } else if (!isQuestionFrame && endsWithQuestion) {
    notes.push("Khung câu này là câu trần thuật/mệnh lệnh, không kết thúc bằng dấu hỏi chấm (?).");
  }

  return { ok: notes.length === 0, notes };
}

/** Evaluate a learner's composed English sentence offline against target frame, old/new words, and mechanics. */
export function evaluateSentenceSubmission(opts: EvaluateSentenceOptions): SentenceEvaluation {
  const normalized = normalizeInputText(opts.sentence);
  const targetFrame = getFrameSpec(opts.frameId);
  const mechanics = checkMechanics(normalized, opts.frameId);

  const detectedGrammarId: GrammarCategoryId = normalized
    ? detectSentenceGrammar(normalized)
    : "present_simple";
  const detectedFrame = getFrameSpec(detectedGrammarId);

  const structural = normalized
    ? validateFrameStructure(normalized, opts.frameId, detectedGrammarId)
    : { ok: false };

  const grammarOk = normalized.length > 0 && structural.ok;

  let grammarMessage: string;
  if (!normalized) {
    grammarMessage = `Hãy viết một câu theo khung «${targetFrame.label}».`;
  } else if (grammarOk) {
    grammarMessage = `Đạt khung ngữ pháp mục tiêu: ${targetFrame.label}.`;
  } else if (structural.reason) {
    grammarMessage = structural.reason;
  } else {
    grammarMessage = `Câu đang nghiêng về «${detectedFrame.label}», chưa đúng khung «${targetFrame.label}» (${targetFrame.formula}).`;
  }

  const oldMatch = matchCueWords(normalized, opts.oldWords);
  const newMatch = matchCueWords(normalized, opts.newWords);
  const oldWordsOk = oldMatch.missing.length === 0;
  const newWordsOk = newMatch.missing.length === 0;
  const collocationsUsed = findCollocationsUsed(normalized, [...opts.oldWords, ...opts.newWords]);

  const passed = grammarOk && oldWordsOk && newWordsOk && mechanics.ok;

  let summaryMessage: string;
  if (passed) {
    summaryMessage =
      collocationsUsed.length > 0
        ? `Rất tốt! Đúng khung «${targetFrame.label}», đủ từ mục tiêu và dùng cụm tự nhiên (${collocationsUsed.join(", ")}).`
        : `Đạt yêu cầu! Đúng khung «${targetFrame.label}» và dùng đủ từ mục tiêu.`;
  } else {
    const issues: string[] = [];
    if (!mechanics.ok) issues.push(mechanics.notes[0]);
    if (!grammarOk) issues.push(grammarMessage);
    if (!oldWordsOk) issues.push(`Thiếu từ cũ cần tự nhớ: ${oldMatch.missing.join(", ")}`);
    if (!newWordsOk) issues.push(`Thiếu từ mới mục tiêu: ${newMatch.missing.join(", ")}`);
    summaryMessage = issues.join(" · ");
  }

  return {
    passed,
    grammarOk,
    detectedGrammarId,
    grammarMessage,
    oldWordsOk,
    matchedOldWords: oldMatch.matched,
    missingOldWords: oldMatch.missing,
    newWordsOk,
    matchedNewWords: newMatch.matched,
    missingNewWords: newMatch.missing,
    collocationsUsed,
    mechanicsOk: mechanics.ok,
    mechanicsNotes: mechanics.notes,
    summaryMessage,
  };
}
