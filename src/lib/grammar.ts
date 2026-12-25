/**
 * Rule-based grammar analyzer for the 7,298 daily-life sentences (`sentences-daily.json`).
 * Pure TypeScript, zero network, zero lookbehind regexes (iOS Safari compatible).
 */

export type GrammarCategoryId =
  | "wh_question"
  | "yesno_question"
  | "modal_question"
  | "conditional"
  | "concession"
  | "cause_purpose"
  | "time_clause"
  | "relative"
  | "there_be"
  | "passive"
  | "perfect"
  | "continuous"
  | "future_modal"
  | "comparative"
  | "imperative"
  | "past_simple"
  | "present_simple";

interface GrammarCategory {
  id: GrammarCategoryId;
  label: string;
  hint: string;
}

export const GRAMMAR_CATEGORIES: readonly GrammarCategory[] = [
  { id: "wh_question", label: "Câu hỏi Wh-", hint: "Dùng từ để hỏi (What, Why, When, Where, Who, How) + trợ động từ." },
  { id: "yesno_question", label: "Câu hỏi Yes/No", hint: "Đảo Do/Does/Did, Am/Is/Are hoặc Have/Has trước chủ ngữ để hỏi Đúng/Sai." },
  { id: "modal_question", label: "Đề nghị / Hỏi Modal", hint: "Đảo Can, Could, Would, Should... lên đầu câu để xin phép, nhờ vả hoặc mời." },
  { id: "conditional", label: "Câu điều kiện", hint: "Dùng if / unless / supposing để nêu giả thiết và kết quả." },
  { id: "concession", label: "Nhượng bộ / Tương phản", hint: "Dùng although / though / despite / whereas để nối hai vế trái ngược." },
  { id: "cause_purpose", label: "Nguyên nhân / Kết quả", hint: "Dùng because / since / so that / so...that nêu lý do, mục đích hay kết quả." },
  { id: "time_clause", label: "Mệnh đề thời gian", hint: "Dùng when / while / as soon as / before / after / until / since + S + V nối hai mốc hành động." },
  { id: "relative", label: "Mệnh đề quan hệ", hint: "Dùng who / which / whose / where / that bổ nghĩa cho danh từ đứng trước." },
  { id: "there_be", label: "Cấu trúc There is/are", hint: "Dùng There is / are / was / were giới thiệu sự tồn tại ở một nơi." },
  { id: "passive", label: "Câu bị động", hint: "Cấu trúc be + phân từ II (V3/V-ed) nhấn mạnh đối tượng chịu tác động." },
  { id: "perfect", label: "Thì hoàn thành", hint: "Dùng have / has / had + V3/V-ed diễn tả trải nghiệm hoặc kết quả." },
  { id: "continuous", label: "Thì tiếp diễn", hint: "Dùng am / is / are / was / were + V-ing diễn tả hành động đang diễn ra." },
  { id: "future_modal", label: "Tương lai / Khuyết thiếu", hint: "Dùng will, going to hoặc can / could / should / must / may / might." },
  { id: "comparative", label: "Câu so sánh", hint: "Dùng more/-er ... than, the most/-est hoặc as ... as để đối chiếu." },
  { id: "imperative", label: "Câu mệnh lệnh", hint: "Mở đầu bằng động từ nguyên mẫu (hoặc Don't / Please / Let's)." },
  { id: "past_simple", label: "Thì quá khứ đơn", hint: "Động từ chia quá khứ (V-ed hoặc bất quy tắc) kể việc đã xảy ra." },
  { id: "present_simple", label: "Thì hiện tại đơn", hint: "Diễn tả thói quen hàng ngày, sự thật hoặc trạng thái hiện tại." },
] as const;

const BY_ID = new Map(GRAMMAR_CATEGORIES.map((c) => [c.id, c]));

export type GrammarGroupId = "question" | "clause" | "tense" | "structure";

interface GrammarGroupMeta {
  id: GrammarGroupId;
  label: string;
}

export const GRAMMAR_GROUPS: readonly GrammarGroupMeta[] = [
  { id: "question", label: "Câu hỏi" },
  { id: "clause", label: "Mệnh đề & Câu ghép" },
  { id: "tense", label: "Thì & Động từ" },
  { id: "structure", label: "Cấu trúc câu" },
] as const;

export const GRAMMAR_GROUP_OF: Record<GrammarCategoryId, GrammarGroupId> = {
  wh_question: "question",
  yesno_question: "question",
  modal_question: "question",
  conditional: "clause",
  concession: "clause",
  cause_purpose: "clause",
  time_clause: "clause",
  relative: "clause",
  there_be: "structure",
  passive: "structure",
  perfect: "tense",
  continuous: "tense",
  future_modal: "tense",
  comparative: "structure",
  imperative: "structure",
  past_simple: "tense",
  present_simple: "tense",
};

interface GrammarDailySample {
  wordId: string;
  en: string;
  vi: string;
}

export const GRAMMAR_DAILY_SAMPLES: Record<GrammarCategoryId, readonly GrammarDailySample[]> = {
  wh_question: [
    { wordId: "why", en: "Why are your shoes still wet this morning?", vi: "Tại sao sáng nay giày của bạn vẫn còn ướt?" },
    { wordId: "when", en: "When does the next bus leave for town?", vi: "Khi nào chuyến xe buýt tiếp theo sẽ rời khỏi thị trấn?" },
  ],
  yesno_question: [
    { wordId: "ever", en: "Have you ever watched the sunrise from a mountain?", vi: "Bạn đã bao giờ ngắm bình minh từ trên núi chưa?" },
    { wordId: "notice", en: "Did you notice the tiny bird outside our window?", vi: "Bạn có để ý thấy chú chim nhỏ bên ngoài cửa sổ của chúng ta không?" },
  ],
  modal_question: [
    { wordId: "use", en: "Can I use your scissors to open this package?", vi: "Tôi có thể dùng kéo của bạn để mở gói này được không?" },
    { wordId: "pen", en: "Could you lend me a pen for this form?", vi: "Bạn có thể cho tôi mượn một cây bút để viết mẫu đơn này được không?" },
  ],
  conditional: [
    { wordId: "raise", en: "Please raise your hand if you need another pencil.", vi: "Hãy giơ tay nếu bạn cần một cây bút chì khác." },
    { wordId: "normally", en: "I normally walk to work unless it rains heavily.", vi: "Tôi thường đi bộ đi làm trừ khi trời mưa to." },
  ],
  concession: [
    { wordId: "although", en: "Although it was raining, we still walked home.", vi: "Dù trời mưa nhưng chúng tôi vẫn đi bộ về nhà." },
    { wordId: "pilot", en: "The pilot landed the plane smoothly despite strong winds.", vi: "Phi công đã hạ cánh máy bay một cách êm ái bất chấp gió mạnh." },
  ],
  cause_purpose: [
    { wordId: "sick", en: "He stayed in bed because he felt sick this morning.", vi: "Anh ấy nằm trên giường vì sáng nay anh ấy cảm thấy ốm." },
    { wordId: "bad", en: "The soup tasted so bad that I stopped eating.", vi: "Món súp có vị tệ đến mức tôi ngừng ăn." },
  ],
  time_clause: [
    { wordId: "let", en: "Please let me know when you arrive home safely.", vi: "Xin vui lòng cho tôi biết khi bạn về đến nhà an toàn." },
    { wordId: "wake", en: "Please wake me before you leave for work.", vi: "Hãy đánh thức tôi trước khi bạn đi làm." },
  ],
  relative: [
    { wordId: "factory", en: "My aunt works at a factory that makes bicycles.", vi: "Dì tôi làm việc tại một nhà máy sản xuất xe đạp." },
    { wordId: "commit", en: "The police arrested someone who had committed a burglary.", vi: "Cảnh sát đã bắt giữ một người thực hiện vụ trộm." },
  ],
  there_be: [
    { wordId: "paint", en: "There is blue paint all over your hands.", vi: "Có sơn màu xanh trên khắp bàn tay của bạn." },
    { wordId: "menu", en: "There are several vegetarian dishes on the menu.", vi: "Có một số món ăn chay trong thực đơn." },
  ],
  passive: [
    { wordId: "century", en: "This bridge was built more than a century ago.", vi: "Cây cầu này được xây dựng cách đây hơn một thế kỷ." },
    { wordId: "wood", en: "This little chair is made entirely of solid wood.", vi: "Chiếc ghế nhỏ này được làm hoàn toàn bằng gỗ nguyên khối." },
  ],
  perfect: [
    { wordId: "price", en: "The price of fresh strawberries has fallen this week.", vi: "Giá dâu tươi tuần này đã giảm." },
    { wordId: "already", en: "I have already packed my bag for tomorrow.", vi: "Tôi đã đóng gói hành lý cho ngày mai rồi." },
  ],
  continuous: [
    { wordId: "clothes", en: "Your clean clothes are drying outside in the sunshine.", vi: "Quần áo sạch sẽ của bạn đang phơi ngoài nắng." },
    { wordId: "tomorrow", en: "We are meeting at the swimming pool tomorrow morning.", vi: "Chúng ta sẽ gặp nhau ở bể bơi vào sáng mai." },
  ],
  future_modal: [
    { wordId: "october", en: "Our local swimming pool will open again in October.", vi: "Hồ bơi địa phương của chúng tôi sẽ mở cửa trở lại vào tháng 10." },
    { wordId: "keep", en: "You can keep the umbrella until the rain stops.", vi: "Bạn có thể giữ chiếc ô cho đến khi tạnh mưa." },
  ],
  comparative: [
    { wordId: "inch", en: "The shelf is an inch wider than the cupboard.", vi: "Kệ rộng hơn tủ một inch." },
    { wordId: "compare", en: "We compared several backpacks before choosing the lightest one.", vi: "Chúng tôi đã so sánh một số chiếc ba lô trước khi chọn chiếc ba lô nhẹ nhất." },
  ],
  imperative: [
    { wordId: "o-clock", en: "Please meet me outside the library at three o'clock.", vi: "Vui lòng gặp tôi bên ngoài thư viện lúc ba giờ." },
    { wordId: "put", en: "Please put your wet umbrella beside the door.", vi: "Vui lòng đặt chiếc ô ướt của bạn bên cạnh cửa." },
  ],
  past_simple: [
    { wordId: "library", en: "I borrowed three books from the library after school.", vi: "Tôi mượn ba cuốn sách từ thư viện sau giờ học." },
    { wordId: "juice", en: "She squeezed fresh orange juice into a glass.", vi: "Cô vắt nước cam tươi vào ly." },
  ],
  present_simple: [
    { wordId: "thursday", en: "We usually meet for lunch at home on Thursday.", vi: "Chúng tôi thường gặp nhau để ăn trưa ở nhà vào thứ Năm." },
    { wordId: "bedroom", en: "My bedroom gets plenty of sunlight in the morning.", vi: "Phòng ngủ của tôi nhận được nhiều ánh sáng mặt trời vào buổi sáng." },
  ],
};

/** Type guard verifying an unknown string is one of the 17 grammar categories. */
export function isGrammarCategoryId(id: string): id is GrammarCategoryId {
  return BY_ID.has(id as GrammarCategoryId);
}

// Exclude V1===V2 base/past-identical verbs (`put, cut, hit, hurt, let, set, shut, cost, read, spread, split, bet, quit`)
// unless reinforced by a past time marker, so habitual present ("I put aside ... every month") is not misread.
const IRREG_PAST = new Set(
  "arose awoke bore beat became began bent bound bit bled blew broke bred brought built burnt burst bought caught chose clung came crept dealt dug did drew dreamt drank drove ate fell fed felt fought found fled flung flew forbade forgot forgave froze got gave went ground grew hung had heard hid held kept knelt knew laid led leant leapt learnt left lent lay lit lost made meant met paid proved rode rang rose ran said saw sought sold sent sewed shook shed shone shot showed shrank sang sank sat slept slid slung spoke sped spent spilt spun spat sprang stood stole stuck stung stank strode struck strung swore swept swelled swam swung took taught tore told thought threw trod understood undertook upset woke wore wove wept won wound withdrew wrote was were".split(
    " ",
  ),
);

const PAST_CONTRACTIONS = new Set(["didn't", "wasn't", "weren't", "hadn't"]);

const PAST_PARTICIPLE_LIST =
  "been gone done made seen taken given written spoken known found built bought caught taught thought brought kept left sent spent lost won met paid read said told had broken chosen driven eaten fallen forgotten frozen hidden ridden risen shaken shown shrunk sung sunk swum thrown worn torn born sworn woken stolen";

const NON_PASSIVE_ADJ = new Set(
  "red tired excited happy sad cold warm open closed interested surprised worried bored scared ready hungry angry late early dark quiet full empty clean dirty wet dry good bad married crowded pleased fried boiled baked roasted cooked grilled delighted shocked prepared disappointed related terrified amazed renowned exhausted confused embarrassed frightened relaxed satisfied stressed thrilled annoyed amused ashamed convinced determined devoted experienced gifted motivated qualified reserved retired skilled talented upset gone".split(
    " ",
  ),
);

const NON_CONTINUOUS_ING = new Set(
  "nothing something everything anything morning evening ceiling building wedding spring ring king thing wing string bring sing during tiring frightening willing unwilling boring interesting exciting amazing surprising confusing annoying worrying disappointing relaxing satisfying shocking challenging demanding promising encouraging missing exhausting refreshing comforting entertaining fascinating inspiring charming stunning outstanding overwhelming welcoming inviting engaging rewarding fulfilling frustrating depressing embarrassing terrifying soothing calming uplifting convincing compelling striking appealing tempting deceiving misleading".split(
    " ",
  ),
);

const IMPERATIVE_STARTS =
  /^(?:Please|Don't|Do not|Never|Always|Let's|Put|Keep|Take|Make|Give|Turn|Open|Close|Check|Clean|Wash|Wipe|Handle|Remember|Try|Read|Write|Bring|Hold|Follow|Avoid|Save|Use|Wear|Look|Listen|Wait|Stop|Stay|Come|Go|Help|Ask|Tell|Show|Find|Leave|Move|Push|Pull|Cut|Mix|Add|Pour|Press|Click|Choose|Select|Be|Eat|Drink|Drive|Walk|Sit|Stand|Pack|Store)\b/;

function classifyQuestionGrammar(t: string): GrammarCategoryId {
  if (
    /^(?:What|Which|Who|Whom|Whose|When|Where|Why|How)\b/i.test(t) ||
    /(?:[:,]\s*(?:but\s+|and\s+|so\s+)?)(?:what|which|who|whom|whose|when|where|why|how)\s+(?:is|are|was|were|do|does|did|can|could|will|would|have|has|had|should)\b/i.test(
      t,
    )
  ) {
    return "wh_question";
  }
  if (
    /^(?:Can|Could|Would|Will|Shall|Should|May|Might|Must)\b/i.test(t) ||
    /(?:,\s*|:\s*|\bSurely you\s+)(?:can|could|would|will|shall|should|may|might)\b/i.test(t)
  ) {
    return "modal_question";
  }
  return "yesno_question";
}

const NON_PAST_ED = new Set([
  "bed",
  "red",
  "shed",
  "fed",
  "led",
  "wed",
  "sled",
  "speed",
  "seed",
  "need",
  "feed",
  "weed",
  "bleed",
  "breed",
  "hundred",
  "deed",
  "reed",
  "aged",
]);

const ADJECTIVAL_USED_PREV = new Set(["a", "an", "the", "this", "that", "these", "those", "my", "your", "his", "her", "our", "their"]);
const NON_3SG_SUBJECT = new Set([
  "people",
  "children",
  "men",
  "women",
  "mice",
  "feet",
  "teeth",
  "geese",
  "police",
  "cattle",
  "staff",
  "crowd",
  "family",
  "team",
  "class",
  "group",
  "they",
  "we",
  "you",
  "i",
]);
const SG_INVARIANT_PAST_RX =
  /^(?:He|She|It|(?:The|A|An|My|Our|His|Her|Your|This|That)\s+(?:[a-z]+\s+)?([a-z]+))\s+(?:just\s+|gently\s+|quickly\s+|slowly\s+|carefully\s+|accidentally\s+|suddenly\s+|already\s+|quietly\s+|firmly\s+|tightly\s+|even\s+)?(put|cut|hit|hurt|set|shut|cost|read|spread|split|bet|quit)\s+([a-z']+)/i;

/** Detect unambiguous 3rd-person singular invariant V1=V2 past verbs ("She cut the apple", "The repair cost..."). */
function hasSingularInvariantPast(sentence: string, hasHabitual: boolean): boolean {
  if (hasHabitual) return false;
  const m = sentence.match(SG_INVARIANT_PAST_RX);
  if (!m) return false;
  const noun = (m[1] || "").toLowerCase();
  if (noun && (noun.endsWith("s") || NON_3SG_SUBJECT.has(noun))) return false;
  const verb = m[2].toLowerCase();
  const after = m[3].toLowerCase();
  // Guard noun phrases like "The total cost includes..." / "The gift set comprises..."
  if ((verb === "cost" || verb === "set" || verb === "cut") && /^(?:is|are|has|have|was|were|[a-z]{3,}s)$/.test(after)) {
    return false;
  }
  return true;
}

function isRegularPastWord(word: string, index: number, words: readonly string[]): boolean {
  if (!/^[a-z]{2,}ed$/.test(word)) return false;
  if (NON_PASSIVE_ADJ.has(word) || NON_PAST_ED.has(word)) return false;
  if (word === "used") {
    const prev = index > 0 ? words[index - 1] : "";
    const next = index + 1 < words.length ? words[index + 1] : "";
    // Reduced relative ("tools used by farmers") or attributive modifier ("this used car")
    if (next === "by" || ADJECTIVAL_USED_PREV.has(prev)) return false;
  }
  return true;
}

/** Classify the primary practical grammar pattern of one daily sentence. */
export function classifyDailyGrammar(sentence: string): GrammarCategory {
  const t = sentence.trim();
  const cleanWords = t.toLowerCase().replace(/[^a-z' ]/g, " ").split(/\s+/).filter(Boolean);
  let id: GrammarCategoryId = "present_simple";

  const bePassiveMatch = t.match(
    new RegExp(
      `\\b(?:is|are|was|were|be|been|being)\\s+(?:not\\s+|often\\s+|usually\\s+|always\\s+|already\\s+|commonly\\s+|widely\\s+|mainly\\s+|mostly\\s+|rarely\\s+|never\\s+|frequently\\s+|sometimes\\s+|still\\s+)?([a-z]{2,}ed|${PAST_PARTICIPLE_LIST.replace(/ /g, "|")})\\b`,
      "i",
    ),
  );
  const havePerfMatch = t.match(
    new RegExp(
      `\\b(?:have|has|had|'ve|'d)\\s+(?:just|already|never|ever|always|often|recently|not|n't)?\\s*([a-z]{2,}ed|${PAST_PARTICIPLE_LIST.replace(/ /g, "|")})\\b`,
      "i",
    ),
  );
  const contMatch = t.match(
    /\b(?:(?:am|is|are|was|were)|(?:i'm|you're|we're|they're|he's|she's|it's|that's|there's|who's|what's))\s+(?:not\s+|always\s+|still\s+|just\s+|now\s+)?([a-z]+ing)\b/i,
  );
  const hasTemporalSinceClause =
    !/^\s*since\b/i.test(t) &&
    /\bsince\s+(?:I|you|he|she|it|we|they|(?:the|a|an|my|our|their|his|her)\s+[a-z]+)\s+[a-z']+/i.test(t);
  const hasTemporalSincePhrase =
    !/^\s*since\b/i.test(t) &&
    /\bsince\s+(?:\d{4}|yesterday|then|childhood|last\s+\w+|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|\d+\s+(?:days|weeks|months|years)\s+ago)\b/i.test(
      t,
    );
  const hasPronounSubjTimeClause =
    /\b(?:when|while|as soon as|until|before|after)\s+(?:I|you|he|she|it|we|they)\s+[a-z']+/i.test(t) ||
    /\b(?:when|while|as soon as)\s+(?:the|a|an|my|our|their|his|her)\s+[a-z]+\s+[a-z]+/i.test(t) ||
    /^(?:When|While|As soon as|Until|Before|After)\s+(?:the|a|an|my|our|their|his|her)\s+[a-z]+\s+(?:is|are|was|were|had|has|[a-z]{2,}ed|[a-z]+s)\b/i.test(
      t,
    ) ||
    hasTemporalSinceClause;

  const hasCausalSince =
    /\bsince\b/i.test(t) && !hasTemporalSinceClause && !hasTemporalSincePhrase;

  if (t.endsWith("?")) {
    id = classifyQuestionGrammar(t);
  } else if (/\b(?:if|unless|provided that|supposing)\b/i.test(t)) {
    id = "conditional";
  } else if (/\b(?:although|even though|though|despite|in spite of|whereas)\b/i.test(t)) {
    id = "concession";
  } else if (
    /\b(?:because|so that|in order to|therefore|as a result)\b/i.test(t) ||
    hasCausalSince ||
    /\bso\s+[a-z]+\s+that\b/i.test(t) ||
    /\bsuch\s+(?:a|an)?\s*[a-z]+\s+[a-z]+\s+that\b/i.test(t)
  ) {
    id = "cause_purpose";
  } else if (hasPronounSubjTimeClause && !/\bonce in a while\b/i.test(t)) {
    id = "time_clause";
  } else if (
    /,\s*(?:which|who|whom|whose|where)\b|\b(?:someone|anyone|everyone|nobody|something|anything|everything|nothing|the one|person|people|man|woman|boy|girl|friend|student|teacher|place|city|town|book|thing|house|shop|dog|cat|movie|song|food|park|way|factory)\s+(?:who|which|that|where)\b/i.test(
      t,
    )
  ) {
    id = "relative";
  } else if (/\bthere\s+(?:is|are|was|were|'s|will be|might be)\b/i.test(t)) {
    id = "there_be";
  } else if (
    bePassiveMatch &&
    !NON_PASSIVE_ADJ.has(bePassiveMatch[1].toLowerCase()) &&
    !NON_PAST_ED.has(bePassiveMatch[1].toLowerCase())
  ) {
    id = "passive";
  } else if (
    havePerfMatch &&
    !NON_PAST_ED.has(havePerfMatch[1].toLowerCase()) &&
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
    /\b(?:more|less)\s+[a-z]+\s+than\b|\b(?!rather\b|other\b|whether\b|either\b|neither\b|mother\b|father\b|brother\b|sister\b|water\b|paper\b|letter\b|order\b|number\b)[a-z]{2,}er\s+than\b|\bthe\s+(?:most|least|best|worst|biggest|smallest|fastest|slowest|tallest|shortest|longest|oldest|youngest|newest|cheapest|nearest|closest|highest|lowest|warmest|coldest|hottest|darkest|brightest|cleanest|heaviest|lightest|strongest|weakest|earliest|latest|hardest|easiest|happiest|saddest|richest|poorest|loudest|quietest|widest|narrowest|deepest|[a-z]{3,}iest)\b|\bas\s+(?!soon\s+as\b|well\s+as\b|far\s+as\b|much\s+as\b|long\s+as\b)[a-z]+\s+as\b/i.test(
      t,
    )
  ) {
    id = "comparative";
  } else if (IMPERATIVE_STARTS.test(t) && !/^(?:Be\s+(?:a|an|the)|Please\s+[a-z]+\s+is)\b/.test(t)) {
    id = "imperative";
  } else {
    const hasRegularPast = cleanWords.some((w, idx) => isRegularPastWord(w, idx, cleanWords));
    const hasIrregularPast = cleanWords.some((w) => IRREG_PAST.has(w) || PAST_CONTRACTIONS.has(w));
    const hasHabitual = /\b(?:every\s+(?:day|week|month|year|morning|night)|usually|always|often|sometimes|normally)\b/i.test(t);
    const hasPastTime = /\byesterday\b(?!'s)|\b(?:last\s+(?:night|week|month|year)|ago)\b/i.test(t);
    if (
      hasIrregularPast ||
      hasRegularPast ||
      hasSingularInvariantPast(t, hasHabitual) ||
      (!hasHabitual && hasPastTime)
    ) {
      id = "past_simple";
    }
  }

  return BY_ID.get(id)!;
}

interface GrammarQuiz {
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
  wh_question: ["yesno_question", "modal_question", "present_simple", "past_simple", "future_modal"],
  yesno_question: ["wh_question", "modal_question", "present_simple", "past_simple", "perfect"],
  modal_question: ["yesno_question", "wh_question", "future_modal", "imperative", "present_simple"],
  conditional: ["concession", "time_clause", "future_modal", "cause_purpose", "present_simple"],
  concession: ["cause_purpose", "conditional", "time_clause", "past_simple", "present_simple"],
  cause_purpose: ["concession", "conditional", "time_clause", "past_simple", "present_simple"],
  time_clause: ["conditional", "cause_purpose", "past_simple", "present_simple", "continuous"],
  relative: ["past_simple", "present_simple", "passive", "time_clause", "cause_purpose"],
  there_be: ["present_simple", "past_simple", "continuous", "passive", "comparative"],
  passive: ["past_simple", "perfect", "continuous", "present_simple", "there_be"],
  perfect: ["past_simple", "passive", "present_simple", "continuous", "yesno_question"],
  continuous: ["present_simple", "past_simple", "passive", "time_clause", "perfect"],
  future_modal: ["modal_question", "present_simple", "conditional", "imperative", "past_simple"],
  comparative: ["present_simple", "past_simple", "there_be", "future_modal", "concession"],
  imperative: ["present_simple", "future_modal", "modal_question", "time_clause", "conditional"],
  past_simple: ["present_simple", "perfect", "passive", "time_clause", "continuous"],
  present_simple: ["past_simple", "continuous", "future_modal", "there_be", "imperative"],
};

/** Build a 3-choice grammar quiz for one daily sentence, deterministically ordered. */
export function buildGrammarQuiz(sentence: string, choiceCount = 3): GrammarQuiz {
  const answer = classifyDailyGrammar(sentence);
  const clampedCount = Math.min(6, Math.max(2, Math.round(choiceCount)));
  const distractors = CONFUSION_NEIGHBORS[answer.id]
    .slice(0, clampedCount - 1)
    .map((id) => BY_ID.get(id)!);
  const items = [answer, ...distractors];
  const seed = stableHash(sentence);
  const rotated = items.map((_, idx) => items[(idx + (seed % items.length)) % items.length]);
  return { answer, choices: rotated };
}

export interface GrammarSentenceItem {
  wordId: string;
  en: string;
  vi: string;
}

export interface GrammarDeckState {
  bag: GrammarCategoryId[];
  last?: GrammarCategoryId;
}

/** Group daily sentences by their classified grammar category, guaranteeing all 17 buckets are non-empty. */
export function groupSentencesByGrammar(
  sentences: Record<string, [string, string]>,
): Map<GrammarCategoryId, GrammarSentenceItem[]> {
  const buckets = new Map<GrammarCategoryId, GrammarSentenceItem[]>();
  for (const cat of GRAMMAR_CATEGORIES) buckets.set(cat.id, []);
  for (const [wordId, pair] of Object.entries(sentences)) {
    const en = pair?.[0];
    if (!en) continue;
    const catId = classifyDailyGrammar(en).id;
    buckets.get(catId)!.push({ wordId, en, vi: pair[1] || "" });
  }
  for (const cat of GRAMMAR_CATEGORIES) {
    const list = buckets.get(cat.id)!;
    if (list.length === 0) {
      list.push(...GRAMMAR_DAILY_SAMPLES[cat.id]);
    }
  }
  return buckets;
}

/** Build a shuffled bag containing all 17 grammar category IDs once, avoiding an immediate repeat of `avoidNext`. */
export function createShuffledGrammarBag(
  rand: () => number = Math.random,
  avoidNext?: GrammarCategoryId,
): GrammarCategoryId[] {
  const ids = GRAMMAR_CATEGORIES.map((c) => c.id);
  for (let i = ids.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = ids[i];
    ids[i] = ids[j];
    ids[j] = tmp;
  }
  if (avoidNext && ids.length > 1 && ids[ids.length - 1] === avoidNext) {
    const swapIdx = Math.floor(rand() * (ids.length - 1));
    const tmp = ids[ids.length - 1];
    ids[ids.length - 1] = ids[swapIdx];
    ids[swapIdx] = tmp;
  }
  return ids;
}

/** Sanitize a persisted grammar deck bag from storage (keeping only valid unique category IDs). */
export function sanitizeGrammarDeck(raw: unknown): GrammarDeckState {
  if (!raw || typeof raw !== "object") return { bag: [] };
  const obj = raw as { bag?: unknown; last?: unknown };
  const seen = new Set<GrammarCategoryId>();
  const bag: GrammarCategoryId[] = [];
  if (Array.isArray(obj.bag)) {
    for (const id of obj.bag) {
      if (typeof id === "string" && isGrammarCategoryId(id) && !seen.has(id)) {
        seen.add(id);
        bag.push(id);
      }
    }
  }
  const last =
    typeof obj.last === "string" && isGrammarCategoryId(obj.last) ? obj.last : undefined;
  return last ? { bag, last } : { bag };
}

/** Draw one sentence from the next grammar category in a shuffled 17-category cycle so every pattern gets reviewed. */
export function drawBalancedGrammarSentence(
  grouped: Map<GrammarCategoryId, GrammarSentenceItem[]>,
  deck: GrammarDeckState,
  rand: () => number = Math.random,
): { item: GrammarSentenceItem; categoryId: GrammarCategoryId; nextDeck: GrammarDeckState } {
  const bag = deck.bag.length > 0 ? [...deck.bag] : createShuffledGrammarBag(rand, deck.last);
  const categoryId = bag.pop()!;
  const pool = grouped.get(categoryId);
  const candidates = pool && pool.length > 0 ? pool : GRAMMAR_DAILY_SAMPLES[categoryId];
  const pickIdx = Math.min(candidates.length - 1, Math.max(0, Math.floor(rand() * candidates.length)));
  return {
    item: candidates[pickIdx],
    categoryId,
    nextDeck: { bag, last: categoryId },
  };
}
