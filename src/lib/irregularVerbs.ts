type IrregularPattern = "AAA" | "ABB" | "ABC" | "ABA";
export type IrregularPatternFilter = "all" | IrregularPattern;

interface IrregularVerb {
  v1: string;
  v2: string;
  v3: string;
  pattern: IrregularPattern;
  vi: string;
  note?: string;
}

interface IrregularPatternMeta {
  id: IrregularPattern;
  label: string;
  summary: string;
}

export const IRREGULAR_PATTERNS: readonly IrregularPatternMeta[] = [
  { id: "AAA", label: "AAA · Giữ nguyên", summary: "V1 = V2 = V3 giống nhau cả 3 cột" },
  { id: "ABB", label: "ABB · V2 = V3", summary: "Quá khứ (V2) và Phân từ II (V3) giống nhau" },
  { id: "ABC", label: "ABC · 3 dạng khác", summary: "Ba cột biến đổi riêng (hoặc V3 khác V1, V2)" },
  { id: "ABA", label: "ABA · V1 = V3", summary: "Nguyên mẫu (V1) và Phân từ II (V3) giống nhau" },
] as const;

type VerbTuple = readonly [string, string, string, IrregularPattern, string, string?];

const VERB_ROWS: readonly VerbTuple[] = [
  ["arise", "arose", "arisen", "ABC", "nảy sinh, phát sinh"],
  ["awake", "awoke", "awoken", "ABC", "thức dậy, đánh thức"],
  ["be", "was / were", "been", "ABC", "thì, là, ở", "I/he/she/it dùng was; you/we/they dùng were"],
  ["bear", "bore", "borne / born", "ABC", "chịu đựng; sinh ra", "was/were born dùng cho nghĩa 'được sinh ra'"],
  ["beat", "beat", "beaten", "ABC", "đánh bại; đập", "V1 và V2 cùng viết là beat; V3 là beaten"],
  ["become", "became", "become", "ABA", "trở thành, trở nên"],
  ["begin", "began", "begun", "ABC", "bắt đầu"],
  ["bend", "bent", "bent", "ABB", "uốn cong, cúi xuống"],
  ["bet", "bet", "bet", "AAA", "đặt cược, cá cược"],
  ["bind", "bound", "bound", "ABB", "buộc, ràng buộc"],
  ["bite", "bit", "bitten", "ABC", "cắn, đốt"],
  ["bleed", "bled", "bled", "ABB", "chảy máu"],
  ["blow", "blew", "blown", "ABC", "thổi"],
  ["break", "broke", "broken", "ABC", "làm vỡ, phá vỡ"],
  ["breed", "bred", "bred", "ABB", "nuôi dưỡng, nhân giống"],
  ["bring", "brought", "brought", "ABB", "mang theo, mang lại"],
  ["broadcast", "broadcast", "broadcast", "AAA", "phát sóng, truyền thanh"],
  ["build", "built", "built", "ABB", "xây dựng"],
  ["burn", "burnt / burned", "burnt / burned", "ABB", "đốt cháy, thiêu đốt"],
  ["burst", "burst", "burst", "AAA", "nổ tung, vỡ òa"],
  ["buy", "bought", "bought", "ABB", "mua"],
  ["cast", "cast", "cast", "AAA", "quăng, ném; đúc; phân vai"],
  ["catch", "caught", "caught", "ABB", "bắt, chụp, kịp chuyến"],
  ["choose", "chose", "chosen", "ABC", "chọn, lựa chọn"],
  ["cling", "clung", "clung", "ABB", "bám chặt, níu chặt"],
  ["come", "came", "come", "ABA", "đến, tới"],
  ["cost", "cost", "cost", "AAA", "trị giá, tiêu tốn"],
  ["creep", "crept", "crept", "ABB", "bò, lẻn, đi rón rén"],
  ["cut", "cut", "cut", "AAA", "cắt, chặt"],
  ["deal", "dealt", "dealt", "ABB", "giải quyết, xử lý; giao dịch"],
  ["dig", "dug", "dug", "ABB", "đào, bới"],
  ["do", "did", "done", "ABC", "làm, thực hiện"],
  ["draw", "drew", "drawn", "ABC", "vẽ; kéo, rút"],
  ["dream", "dreamt / dreamed", "dreamt / dreamed", "ABB", "mơ, ước mơ"],
  ["drink", "drank", "drunk", "ABC", "uống"],
  ["drive", "drove", "driven", "ABC", "lái xe; thúc đẩy"],
  ["eat", "ate", "eaten", "ABC", "ăn"],
  ["fall", "fell", "fallen", "ABC", "ngã, rơi, giảm xuống"],
  ["feed", "fed", "fed", "ABB", "cho ăn, nuôi sống"],
  ["feel", "felt", "felt", "ABB", "cảm thấy, cảm nhận"],
  ["fight", "fought", "fought", "ABB", "chiến đấu, đấu tranh"],
  ["find", "found", "found", "ABB", "tìm thấy, nhận thấy"],
  ["flee", "fled", "fled", "ABB", "chạy trốn, tẩu thoát"],
  ["fling", "flung", "flung", "ABB", "ném mạnh, vứt mạnh"],
  ["fly", "flew", "flown", "ABC", "bay, đi máy bay"],
  ["forbid", "forbade", "forbidden", "ABC", "cấm, ngăn cấm"],
  ["foresee", "foresaw", "foreseen", "ABC", "thấy trước, dự đoán trước"],
  ["forget", "forgot", "forgotten", "ABC", "quên"],
  ["forgive", "forgave", "forgiven", "ABC", "tha thứ"],
  ["freeze", "froze", "frozen", "ABC", "đóng băng, đông cứng"],
  ["get", "got", "got / gotten", "ABB", "nhận được, trở nên", "Anh-Anh dùng V3 là got; Anh-Mỹ hay dùng gotten"],
  ["give", "gave", "given", "ABC", "cho, tặng, đưa"],
  ["go", "went", "gone", "ABC", "đi"],
  ["grind", "ground", "ground", "ABB", "xay, nghiền, mài"],
  ["grow", "grew", "grown", "ABC", "mọc, lớn lên, phát triển; trồng"],
  ["hang", "hung", "hung", "ABB", "treo, móc", "Nghĩa 'xử tử treo cổ' chia có quy tắc: hanged"],
  ["have", "had", "had", "ABB", "có, dùng bữa"],
  ["hear", "heard", "heard", "ABB", "nghe thấy"],
  ["hide", "hid", "hidden", "ABC", "giấu, trốn, ẩn náu"],
  ["hit", "hit", "hit", "AAA", "đánh, đụng, va chạm"],
  ["hold", "held", "held", "ABB", "giữ, cầm; tổ chức"],
  ["hurt", "hurt", "hurt", "AAA", "làm đau, tổn thương"],
  ["keep", "kept", "kept", "ABB", "giữ, duy trì"],
  ["kneel", "knelt / kneeled", "knelt / kneeled", "ABB", "quỳ gối"],
  ["know", "knew", "known", "ABC", "biết, quen biết"],
  ["lay", "laid", "laid", "ABB", "đặt, để xuống; đẻ trứng", "Phân biệt với lie – lay – lain (nằm)"],
  ["lead", "led", "led", "ABB", "dẫn dắt, lãnh đạo", "Đọc /liːd/ (dẫn dắt); khác danh từ /led/ nghĩa 'kim loại chì'"],
  ["lean", "leant / leaned", "leant / leaned", "ABB", "tựa vào, nghiêng"],
  ["leap", "leapt / leaped", "leapt / leaped", "ABB", "nhảy vọt, phóng qua"],
  ["learn", "learnt / learned", "learnt / learned", "ABB", "học, biết được"],
  ["leave", "left", "left", "ABB", "rời đi, để lại"],
  ["lend", "lent", "lent", "ABB", "cho mượn, cho vay"],
  ["let", "let", "let", "AAA", "cho phép, để cho"],
  ["lie", "lay", "lain", "ABC", "nằm xuống", "Nghĩa 'nói dối' chia có quy tắc: lie – lied – lied"],
  ["light", "lit / lighted", "lit / lighted", "ABB", "thắp sáng, châm lửa"],
  ["lose", "lost", "lost", "ABB", "mất, đánh mất; thua"],
  ["make", "made", "made", "ABB", "làm, chế tạo, tạo ra"],
  ["mean", "meant", "meant", "ABB", "có nghĩa là; dự định"],
  ["meet", "met", "met", "ABB", "gặp gỡ, đáp ứng"],
  ["mislead", "misled", "misled", "ABB", "đánh lừa, dẫn sai hướng"],
  ["overcome", "overcame", "overcome", "ABA", "vượt qua, khắc phục"],
  ["overtake", "overtook", "overtaken", "ABC", "vượt lên, bắt kịp"],
  ["pay", "paid", "paid", "ABB", "trả tiền, thanh toán"],
  ["prove", "proved", "proven / proved", "ABC", "chứng minh"],
  ["put", "put", "put", "AAA", "đặt, để"],
  ["quit", "quit", "quit", "AAA", "từ bỏ, nghỉ việc"],
  ["read", "read", "read", "AAA", "đọc", "V1 đọc /riːd/; V2 và V3 viết giống nhưng đọc /red/"],
  ["rebuild", "rebuilt", "rebuilt", "ABB", "xây dựng lại"],
  ["rewrite", "rewrote", "rewritten", "ABC", "viết lại"],
  ["ride", "rode", "ridden", "ABC", "cưỡi, đi xe (đạp/máy)"],
  ["ring", "rang", "rung", "ABC", "rung chuông, gọi điện", "Nghĩa 'rung chuông, gọi điện'; khác danh từ 'chiếc nhẫn'"],
  ["rise", "rose", "risen", "ABC", "mọc lên, tăng lên, đứng dậy"],
  ["run", "ran", "run", "ABA", "chạy; vận hành"],
  ["say", "said", "said", "ABB", "nói"],
  ["see", "saw", "seen", "ABC", "nhìn thấy, hiểu"],
  ["seek", "sought", "sought", "ABB", "tìm kiếm, theo đuổi"],
  ["sell", "sold", "sold", "ABB", "bán"],
  ["send", "sent", "sent", "ABB", "gửi đi"],
  ["set", "set", "set", "AAA", "đặt, thiết lập; lặn (mặt trời)"],
  ["sew", "sewed", "sewn / sewed", "ABC", "may, khâu"],
  ["shake", "shook", "shaken", "ABC", "lắc, rung, bắt tay"],
  ["shed", "shed", "shed", "AAA", "rụng, trút bỏ, rơi (nước mắt)"],
  ["shine", "shone", "shone", "ABB", "chiếu sáng, tỏa sáng"],
  ["shoot", "shot", "shot", "ABB", "bắn; quay phim, chụp ảnh"],
  ["show", "showed", "shown", "ABC", "cho xem, chỉ ra, thể hiện"],
  ["shrink", "shrank", "shrunk", "ABC", "co lại, thu nhỏ"],
  ["shut", "shut", "shut", "AAA", "đóng lại, khép lại"],
  ["sing", "sang", "sung", "ABC", "hát"],
  ["sink", "sank", "sunk", "ABC", "chìm, giảm xuống"],
  ["sit", "sat", "sat", "ABB", "ngồi"],
  ["sleep", "slept", "slept", "ABB", "ngủ"],
  ["slide", "slid", "slid", "ABB", "trượt, lướt"],
  ["sling", "slung", "slung", "ABB", "ném, đeo túi qua vai"],
  ["smell", "smelt / smelled", "smelt / smelled", "ABB", "ngửi, có mùi"],
  ["speak", "spoke", "spoken", "ABC", "nói, phát biểu"],
  ["speed", "sped / speeded", "sped / speeded", "ABB", "tăng tốc, chạy nhanh"],
  ["spend", "spent", "spent", "ABB", "tiêu tiền, dành thời gian"],
  ["spill", "spilt / spilled", "spilt / spilled", "ABB", "làm đổ, tràn ra"],
  ["spin", "spun", "spun", "ABB", "quay tròn, xoay"],
  ["spit", "spat", "spat", "ABB", "nhổ, phun ra"],
  ["split", "split", "split", "AAA", "tách ra, chia đôi"],
  ["spread", "spread", "spread", "AAA", "lan truyền, trải rộng"],
  ["spring", "sprang", "sprung", "ABC", "nhảy vọt, bật lên"],
  ["stand", "stood", "stood", "ABB", "đứng; chịu đựng"],
  ["steal", "stole", "stolen", "ABC", "ăn trộm, đánh cắp"],
  ["stick", "stuck", "stuck", "ABB", "dán, dính; mắc kẹt"],
  ["sting", "stung", "stung", "ABB", "châm, đốt (ong)"],
  ["stink", "stank", "stunk", "ABC", "bốc mùi hôi"],
  ["stride", "strode", "stridden", "ABC", "bước dài, sải bước"],
  ["strike", "struck", "struck", "ABB", "đánh, đập; đình công"],
  ["string", "strung", "strung", "ABB", "xâu chuỗi, căng dây"],
  ["strive", "strove", "striven", "ABC", "phấn đấu, nỗ lực"],
  ["swear", "swore", "sworn", "ABC", "thề; chửi thề"],
  ["sweep", "swept", "swept", "ABB", "quét dọn, càn quét"],
  ["swell", "swelled", "swollen", "ABC", "sưng lên, phồng lên"],
  ["swim", "swam", "swum", "ABC", "bơi lội"],
  ["swing", "swung", "swung", "ABB", "đung đưa, vung tay"],
  ["take", "took", "taken", "ABC", "lấy, mang đi; mất thời gian"],
  ["teach", "taught", "taught", "ABB", "dạy học, hướng dẫn"],
  ["tear", "tore", "torn", "ABC", "xé rách", "Đọc /teə/ (xé rách); khác danh từ /tɪə/ nghĩa 'nước mắt'"],
  ["tell", "told", "told", "ABB", "kể, bảo, cho biết"],
  ["think", "thought", "thought", "ABB", "nghĩ, suy nghĩ"],
  ["throw", "threw", "thrown", "ABC", "ném, quăng"],
  ["tread", "trod", "trodden", "ABC", "giẫm lên, bước lên"],
  ["undergo", "underwent", "undergone", "ABC", "trải qua, chịu đựng"],
  ["understand", "understood", "understood", "ABB", "hiểu"],
  ["undertake", "undertook", "undertaken", "ABC", "đảm nhận, cam kết thực hiện"],
  ["upset", "upset", "upset", "AAA", "làm buồn; làm đổ, xáo trộn"],
  ["wake", "woke", "woken", "ABC", "thức dậy, đánh thức"],
  ["wear", "wore", "worn", "ABC", "mặc, đội, đeo; mài mòn"],
  ["weave", "wove", "woven", "ABC", "dệt, đan"],
  ["weep", "wept", "wept", "ABB", "khóc, rơi nước mắt"],
  ["win", "won", "won", "ABB", "thắng, giành được"],
  ["wind", "wound", "wound", "ABB", "quấn, cuộn, lên dây cót", "Đọc /waɪnd/ (quấn, cuộn); khác danh từ /wɪnd/ nghĩa 'gió'"],
  ["withdraw", "withdrew", "withdrawn", "ABC", "rút lui, rút tiền"],
  ["write", "wrote", "written", "ABC", "viết"],
];

export const IRREGULAR_VERBS: readonly IrregularVerb[] = VERB_ROWS.map(
  ([v1, v2, v3, pattern, vi, note]) => (note ? { v1, v2, v3, pattern, vi, note } : { v1, v2, v3, pattern, vi }),
);

/** Extract the first spoken/canonical form from multi-variant entries like `"burnt / burned"`. */
export function primaryVerbForm(form: string): string {
  const first = form.split("/")[0] ?? form;
  return first.trim();
}

const IRREGULAR_BY_V1: ReadonlyMap<string, IrregularVerb> = new Map(
  IRREGULAR_VERBS.map((verb) => [verb.v1.toLowerCase(), verb]),
);

/** Lookup an irregular verb entry by its base form (V1), case-insensitively. */
export function lookupIrregularVerb(word: string): IrregularVerb | undefined {
  return IRREGULAR_BY_V1.get(word.trim().toLowerCase());
}

/** Extract normalized accepted variants for an irregular verb form (e.g. `"was / were"` -> `["was", "were"]`). */
export function verbFormCandidates(expected: string): string[] {
  return expected
    .split("/")
    .map((part) => part.trim().toLowerCase().replace(/\s+/g, " "))
    .filter(Boolean);
}

/** Check whether a learner's typed input matches an irregular verb column (accepting slash variants like `was / were`). */
export function matchesVerbForm(input: string, expected: string): boolean {
  const norm = input.trim().toLowerCase().replace(/\s+/g, " ");
  if (!norm) return false;
  const full = expected.trim().toLowerCase().replace(/\s+/g, " ");
  if (norm === full) return true;
  return verbFormCandidates(expected).includes(norm);
}

/** Normalize Latin + Vietnamese text for diacritics-insensitive substring search. */
export function normalizeSearchText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .trim();
}

/** Filter irregular verbs by search query (V1, V2, V3, Vietnamese meaning) and pattern group. */
export function filterIrregularVerbs(
  verbs: readonly IrregularVerb[],
  query: string,
  pattern: IrregularPatternFilter = "all",
): IrregularVerb[] {
  const q = normalizeSearchText(query);
  return verbs.filter((verb) => {
    if (pattern !== "all" && verb.pattern !== pattern) return false;
    if (!q) return true;
    const haystack = [
      verb.v1,
      verb.v2,
      verb.v3,
      normalizeSearchText(verb.vi),
      verb.note ? normalizeSearchText(verb.note) : "",
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

/** Count how many irregular verbs belong to each conjugation pattern. */
export function countIrregularPatterns(verbs: readonly IrregularVerb[]): Record<IrregularPattern, number> {
  const counts: Record<IrregularPattern, number> = { AAA: 0, ABB: 0, ABC: 0, ABA: 0 };
  for (const verb of verbs) {
    counts[verb.pattern] += 1;
  }
  return counts;
}
