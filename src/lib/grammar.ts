/**
 * Rule-based grammar analyzer for the 7,298 daily-life sentences (`sentences-daily.json`).
 * Pure TypeScript, zero network, zero lookbehind regexes (iOS Safari compatible).
 */

export type GrammarCategoryId =
  | "question"
  | "conditional"
  | "concession"
  | "cause_purpose"
  | "relative"
  | "passive"
  | "perfect"
  | "continuous"
  | "future_modal"
  | "comparative"
  | "imperative"
  | "past_simple"
  | "present_simple";

export interface GrammarCategory {
  id: GrammarCategoryId;
  label: string;
  hint: string;
}

export const GRAMMAR_CATEGORIES: readonly GrammarCategory[] = [
  { id: "question", label: "Câu hỏi", hint: "Kết thúc bằng dấu ?, đảo trợ động từ hoặc dùng từ để hỏi." },
  { id: "conditional", label: "Câu điều kiện", hint: "Dùng if / unless để nêu giả thiết và kết quả." },
  { id: "concession", label: "Nhượng bộ / Tương phản", hint: "Dùng although / though / despite / whereas để nối hai vế trái ngược." },
  { id: "cause_purpose", label: "Nguyên nhân / Mục đích", hint: "Dùng because / since / so that / in order to nêu lý do hoặc mục đích." },
  { id: "relative", label: "Mệnh đề quan hệ", hint: "Dùng who / which / whose / where / that bổ nghĩa cho danh từ đứng trước." },
  { id: "passive", label: "Câu bị động", hint: "Cấu trúc be + phân từ II (V3/V-ed) nhấn mạnh đối tượng chịu tác động." },
  { id: "perfect", label: "Thì hoàn thành", hint: "Dùng have / has / had + V3/V-ed diễn tả trải nghiệm hoặc kết quả." },
  { id: "continuous", label: "Thì tiếp diễn", hint: "Dùng am / is / are / was / were + V-ing diễn tả hành động đang diễn ra." },
  { id: "future_modal", label: "Tương lai / Khuyết thiếu", hint: "Dùng will, going to hoặc can / could / should / must / may / might." },
  { id: "comparative", label: "Câu so sánh", hint: "Dùng more/-er ... than, the most/-est hoặc as ... as để đối chiếu." },
  { id: "imperative", label: "Câu mệnh lệnh / Đề nghị", hint: "Mở đầu bằng động từ nguyên mẫu (hoặc Don't / Please / Let's)." },
  { id: "past_simple", label: "Thì quá khứ đơn", hint: "Động từ chia quá khứ (V-ed hoặc bất quy tắc) kể việc đã xảy ra." },
  { id: "present_simple", label: "Thì hiện tại đơn", hint: "Diễn tả thói quen hàng ngày, sự thật hoặc trạng thái hiện tại." },
] as const;

const BY_ID = new Map(GRAMMAR_CATEGORIES.map((c) => [c.id, c]));

// Exclude V1===V2 base/past-identical verbs (`put, cut, hit, hurt, let, set, shut, cost, read, spread, split, bet, quit`)
// unless reinforced by a past time marker, so habitual present ("I put aside ... every month") is not misread.
const IRREG_PAST = new Set(
  "arose awoke bore beat became began bent bound bit bled blew broke bred brought built burnt burst bought caught chose clung came crept dealt dug did drew dreamt drank drove ate fell fed felt fought found fled flung flew forbade forgot forgave froze got gave went ground grew hung had heard hid held kept knelt knew laid led leant leapt learnt left lent lay lit lost made meant met paid proved rode rang rose ran said saw sought sold sent sewed shook shed shone shot showed shrank sang sank sat slept slid slung spoke sped spent spilt spun spat sprang stood stole stuck stung stank strode struck strung swore swept swelled swam swung took taught tore told thought threw trod understood undertook upset woke wore wove wept won wound withdrew wrote was were".split(
    " ",
  ),
);

const PAST_PARTICIPLE_LIST =
  "been gone done made seen taken given written spoken known found built bought caught taught thought brought kept left sent spent lost won met paid read said told had broken chosen driven eaten fallen forgotten frozen hidden ridden risen shaken shown shrunk sung sunk swum thrown worn torn born sworn woken stolen";

const NON_PASSIVE_ADJ = new Set(
  "red tired excited happy sad cold warm open closed interested surprised worried bored scared ready hungry angry late early dark quiet full empty clean dirty wet dry good bad married crowded pleased fried boiled baked roasted cooked grilled".split(
    " ",
  ),
);

const NON_CONTINUOUS_ING = new Set(
  "nothing something everything anything morning evening ceiling building wedding spring ring king thing wing string bring sing during".split(
    " ",
  ),
);

const IMPERATIVE_STARTS =
  /^(?:Please|Don't|Do not|Never|Always|Let's|Put|Keep|Take|Make|Give|Turn|Open|Close|Check|Clean|Wash|Wipe|Handle|Remember|Try|Read|Write|Bring|Hold|Follow|Avoid|Save|Use|Wear|Look|Listen|Wait|Stop|Stay|Come|Go|Help|Ask|Tell|Show|Find|Leave|Move|Push|Pull|Cut|Mix|Add|Pour|Press|Click|Choose|Select|Be|Eat|Drink|Drive|Walk|Sit|Stand|Pack|Store)\b/;

/** Classify the primary practical grammar pattern of one daily sentence. */
export function classifyDailyGrammar(sentence: string): GrammarCategory {
  const t = sentence.trim();
  const cleanWords = t.toLowerCase().replace(/[^a-z' ]/g, " ").split(/\s+/).filter(Boolean);
  let id: GrammarCategoryId = "present_simple";

  const bePassiveMatch = t.match(
    new RegExp(
      `\\b(?:is|are|was|were|be|been|being)\\s+(?:not\\s+|often\\s+|usually\\s+|always\\s+|already\\s+)?([a-z]{3,}ed|${PAST_PARTICIPLE_LIST.replace(/ /g, "|")})\\b`,
      "i",
    ),
  );
  const havePerfMatch = t.match(
    new RegExp(
      `\\b(?:have|has|had|'ve|'d)\\s+(?:just|already|never|ever|always|often|recently|not|n't)?\\s*([a-z]{3,}ed|${PAST_PARTICIPLE_LIST.replace(/ /g, "|")})\\b`,
      "i",
    ),
  );
  const contMatch = t.match(
    /\b(?:am|is|are|was|were|'m|'re|'s)\s+(?:not\s+|always\s+|still\s+|just\s+|now\s+)?([a-z]+ing)\b/i,
  );

  if (t.endsWith("?")) {
    id = "question";
  } else if (/\b(?:if|unless|provided that)\b/i.test(t)) {
    id = "conditional";
  } else if (/\b(?:although|even though|though|despite|in spite of|whereas)\b/i.test(t)) {
    id = "concession";
  } else if (/\b(?:because|since|so that|in order to|therefore|as a result)\b/i.test(t)) {
    id = "cause_purpose";
  } else if (
    /,\s*(?:which|who|whom|whose|where)\b|\b(?:someone|anyone|everyone|nobody|something|anything|everything|nothing|the one|person|people|man|woman|boy|girl|friend|student|teacher|place|city|town|book|thing|house|shop|dog|cat|movie|song|food|park|way)\s+(?:who|which|that|where)\b/i.test(
      t,
    )
  ) {
    id = "relative";
  } else if (
    bePassiveMatch &&
    !NON_PASSIVE_ADJ.has(bePassiveMatch[1].toLowerCase())
  ) {
    id = "passive";
  } else if (
    havePerfMatch &&
    !["fried", "boiled", "baked", "roasted", "cooked", "grilled", "red", "limited"].includes(
      havePerfMatch[1].toLowerCase(),
    )
  ) {
    id = "perfect";
  } else if (contMatch && !NON_CONTINUOUS_ING.has(contMatch[1].toLowerCase())) {
    id = "continuous";
  } else if (
    /\b(?:will|won't|'ll|shall|can|cannot|can't|could|couldn't|may|might|must|mustn't|should|shouldn't|would|wouldn't)\b/i.test(
      t,
    ) ||
    /\b(?:am|is|are)\s+going\s+to\b/i.test(t)
  ) {
    id = "future_modal";
  } else if (
    /\b(?:more|less)\s+[a-z]+\s+than\b|\b[a-z]{2,}er\s+than\b|\bthe\s+(?:most|least|best|worst|biggest|smallest|fastest|slowest|tallest|shortest|longest|oldest|youngest|newest|cheapest|nearest|closest|highest|lowest|warmest|coldest|hottest|darkest|brightest|cleanest|heaviest|lightest|strongest|weakest|earliest|latest|hardest|easiest|happiest|saddest|richest|poorest|loudest|quietest|widest|narrowest|deepest|[a-z]{3,}iest)\b|\bas\s+(?!soon\s+as\b|well\s+as\b|far\s+as\b|much\s+as\b|long\s+as\b)[a-z]+\s+as\b/i.test(
      t,
    )
  ) {
    id = "comparative";
  } else if (IMPERATIVE_STARTS.test(t) && !/^(?:Be\s+(?:a|an|the)|Please\s+[a-z]+\s+is)\b/.test(t)) {
    id = "imperative";
  } else {
    const hasRegularPast = cleanWords.some(
      (w) => /^[a-z]{3,}ed$/.test(w) && !NON_PASSIVE_ADJ.has(w) && !["bed", "red", "shed", "fed", "led", "wed", "sled", "speed", "seed", "need", "feed", "weed", "bleed", "breed", "hundred"].includes(w),
    );
    const hasIrregularPast = cleanWords.some((w) => IRREG_PAST.has(w));
    const hasHabitual = /\b(?:every\s+(?:day|week|month|year|morning|night)|usually|always|often|sometimes|normally)\b/i.test(t);
    const hasPastTime = /\byesterday\b(?!'s)|\b(?:last\s+(?:night|week|month|year)|ago)\b/i.test(t);
    if (hasIrregularPast || hasRegularPast || (!hasHabitual && hasPastTime)) {
      id = "past_simple";
    }
  }

  return BY_ID.get(id)!;
}

export interface GrammarQuiz {
  answer: GrammarCategory;
  choices: GrammarCategory[];
}

function stableHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

const CONFUSION_NEIGHBORS: Record<GrammarCategoryId, GrammarCategoryId[]> = {
  question: ["present_simple", "future_modal", "past_simple"],
  conditional: ["concession", "future_modal", "cause_purpose"],
  concession: ["cause_purpose", "conditional", "past_simple"],
  cause_purpose: ["concession", "conditional", "present_simple"],
  relative: ["past_simple", "present_simple", "passive"],
  passive: ["past_simple", "perfect", "continuous"],
  perfect: ["past_simple", "passive", "present_simple"],
  continuous: ["present_simple", "past_simple", "passive"],
  future_modal: ["present_simple", "conditional", "imperative"],
  comparative: ["present_simple", "past_simple", "future_modal"],
  imperative: ["present_simple", "future_modal", "question"],
  past_simple: ["present_simple", "perfect", "passive"],
  present_simple: ["past_simple", "continuous", "future_modal"],
};

/** Build a compact 3-choice grammar quiz for one daily sentence, deterministically ordered. */
export function buildGrammarQuiz(sentence: string): GrammarQuiz {
  const answer = classifyDailyGrammar(sentence);
  const distractors = CONFUSION_NEIGHBORS[answer.id].slice(0, 2).map((id) => BY_ID.get(id)!);
  const items = [answer, ...distractors];
  const seed = stableHash(sentence);
  const rotated = items.map((_, idx) => items[(idx + (seed % items.length)) % items.length]);
  return { answer, choices: rotated };
}
