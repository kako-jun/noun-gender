// UI の文言（11言語）。ブランド名 "Noun Gender" は全言語で同じ。
// 語・定義・例文などの「データ」はここに置かない（meanings.json が持つ）。ここは画面の部品の文言だけ。
// 言語の自称（言語切替の表示名）。言語を足すときはここと T・DOMAIN・BCP47 に足す。並びが切替の並びになる。
export const LANG_NAMES = { ja: '日本語', en: 'English', zh: '中文', fr: 'Français', de: 'Deutsch', es: 'Español', it: 'Italiano', pt: 'Português', ru: 'Русский', ar: 'العربية', hi: 'हिन्दी' };
// 文言・データが準備済みの全言語
export const UI_LANGS = Object.keys(LANG_NAMES);
// 実際に選べる（公開する）言語。ここに足すだけで、切替・初期言語・保存値の判定が追従する。
// 他の言語は準備済みのまま非公開（?ui=all を付けた URL でだけ全言語が選べる。検査用）。
export const PUBLIC_UI_LANGS = ['ja', 'en'];
// 足場（フォールバック）の言語。選んだ言語のデータが欠けているときだけ使い、使った箇所には .fb の印を付ける。
export const FALLBACK_LANG = 'en';
export const BRAND = 'Noun Gender';

// {n} {q} {lang} {id} は呼び出し側が置き換える
export const T = {
  intro: {
    ja: '意味から引く、名詞の性の辞典。フランス語・ドイツ語など各言語の語・冠詞・性がひと目でわかる。',
    en: 'A dictionary of noun gender, organized by meaning. See the words, articles and genders in French, German, Spanish and more at a glance.',
    zh: '按意义查询的名词性别词典。法语、德语、西班牙语等各语言的词、冠词和性别一目了然。',
    fr: 'Un dictionnaire du genre des noms, classé par sens. Mots, articles et genres en français, allemand, espagnol et plus encore, d’un coup d’œil.',
    de: 'Ein Wörterbuch des Nomengeschlechts, nach Bedeutungen geordnet. Wörter, Artikel und Genus auf Französisch, Deutsch, Spanisch und mehr auf einen Blick.',
    es: 'Un diccionario del género de los sustantivos, organizado por significado. Palabras, artículos y géneros en francés, alemán, español y más, de un vistazo.',
    it: 'Un dizionario del genere dei nomi, organizzato per significato. Parole, articoli e generi in francese, tedesco, spagnolo e altre lingue, a colpo d’occhio.',
    pt: 'Um dicionário do género dos substantivos, organizado por significado. Palavras, artigos e géneros em francês, alemão, espanhol e mais, num relance.',
    ru: 'Словарь рода существительных, организованный по значениям. Слова, артикли и род во французском, немецком, испанском и других языках — с первого взгляда.',
    ar: 'قاموس لجنس الأسماء مرتّب حسب المعنى. الكلمات وأدوات التعريف والجنس في الفرنسية والألمانية والإسبانية وغيرها بنظرة واحدة.',
    hi: 'अर्थ से खोजने वाला संज्ञा-लिंग का शब्दकोश। फ़्रेंच, जर्मन, स्पैनिश आदि भाषाओं के शब्द, उपपद और लिंग एक नज़र में।',
  },
  placeholder: {
    ja: '語を入力（例: 喜び / joie / bank）', en: 'Type a word (e.g. joy / joie / Bank)', zh: '输入词语（例：喜悦 / joie / bank）',
    fr: 'Saisir un mot (ex. joie / joy / Bank)', de: 'Wort eingeben (z. B. Freude / joie / bank)', es: 'Escribe una palabra (p. ej. alegría / joie / bank)',
    it: 'Scrivi una parola (es. gioia / joie / bank)', pt: 'Digite uma palavra (ex. alegria / joie / bank)', ru: 'Введите слово (напр. радость / joie / bank)',
    ar: 'اكتب كلمة (مثال: فرح / joie / bank)', hi: 'शब्द लिखें (जैसे खुशी / joie / bank)',
  },
  search: { ja: '検索', en: 'Search', zh: '搜索', fr: 'Rechercher', de: 'Suchen', es: 'Buscar', it: 'Cerca', pt: 'Pesquisar', ru: 'Поиск', ar: 'بحث', hi: 'खोज' },
  uiLangLbl: { ja: 'UI言語', en: 'UI language', zh: '界面语言', fr: 'Langue de l’interface', de: 'Sprache der Oberfläche', es: 'Idioma de la interfaz', it: 'Lingua dell’interfaccia', pt: 'Idioma da interface', ru: 'Язык интерфейса', ar: 'لغة الواجهة', hi: 'इंटरफ़ेस की भाषा' },
  dictLbl: { ja: '辞書言語:', en: 'Dictionary languages:', zh: '词典语言：', fr: 'Langues du dictionnaire :', de: 'Wörterbuchsprachen:', es: 'Idiomas del diccionario:', it: 'Lingue del dizionario:', pt: 'Idiomas do dicionário:', ru: 'Языки словаря:', ar: 'لغات القاموس:', hi: 'शब्दकोश की भाषाएँ:' },
  dictAll: { ja: 'すべて', en: 'All', zh: '全部', fr: 'Tous', de: 'Alle', es: 'Todos', it: 'Tutti', pt: 'Todos', ru: 'Все', ar: 'الكل', hi: 'सभी' },
  clear: { ja: '入力を消す', en: 'Clear search', zh: '清除输入', fr: 'Effacer la recherche', de: 'Eingabe löschen', es: 'Borrar búsqueda', it: 'Cancella ricerca', pt: 'Limpar pesquisa', ru: 'Очистить поиск', ar: 'مسح البحث', hi: 'खोज मिटाएँ' },
  back: { ja: '戻る', en: 'Back', zh: '返回', fr: 'Retour', de: 'Zurück', es: 'Atrás', it: 'Indietro', pt: 'Voltar', ru: 'Назад', ar: 'رجوع', hi: 'वापस' },
  statM: { ja: '意味 {n}', en: '{n} meanings', zh: '意义 {n}', fr: '{n} sens', de: '{n} Bedeutungen', es: '{n} significados', it: '{n} significati', pt: '{n} significados', ru: 'Значений: {n}', ar: '{n} معنى', hi: '{n} अर्थ' },
  statW: { ja: '語 {n}', en: '{n} words', zh: '词 {n}', fr: '{n} mots', de: '{n} Wörter', es: '{n} palabras', it: '{n} parole', pt: '{n} palavras', ru: 'Слов: {n}', ar: '{n} كلمة', hi: '{n} शब्द' },
  statL: { ja: '辞書言語 {n}', en: '{n} languages', zh: '词典语言 {n}', fr: '{n} langues', de: '{n} Sprachen', es: '{n} idiomas', it: '{n} lingue', pt: '{n} idiomas', ru: 'Языков: {n}', ar: '{n} لغات', hi: '{n} भाषाएँ' },
  visits: { ja: '閲覧 {n} 回', en: '{n} visits', zh: '访问 {n} 次', fr: '{n} visites', de: '{n} Besuche', es: '{n} visitas', it: '{n} visite', pt: '{n} visitas', ru: 'Просмотров: {n}', ar: '{n} زيارة', hi: '{n} बार देखा गया' },
  matchedWord: { ja: '{lang}の「{w}」に一致', en: 'Matches “{w}” in {lang}', zh: '匹配{lang}的“{w}”', fr: 'Correspond à « {w} » en {lang}', de: 'Treffer: „{w}“ ({lang})', es: 'Coincide con «{w}» en {lang}', it: 'Corrisponde a «{w}» in {lang}', pt: 'Corresponde a «{w}» em {lang}', ru: 'Совпадает «{w}» ({lang})', ar: 'تطابق «{w}» في {lang}', hi: '{lang} में «{w}» से मेल' },
  matchedGlossLine: { ja: '定義に一致', en: 'Matches the definition', zh: '匹配定义', fr: 'Correspond à la définition', de: 'Treffer in der Definition', es: 'Coincide con la definición', it: 'Corrisponde alla definizione', pt: 'Corresponde à definição', ru: 'Совпадает с определением', ar: 'تطابق التعريف', hi: 'परिभाषा से मेल' },
  random: { ja: 'ランダム', en: 'Random', zh: '随机', fr: 'Au hasard', de: 'Zufall', es: 'Al azar', it: 'A caso', pt: 'Aleatório', ru: 'Случайно', ar: 'عشوائي', hi: 'यादृच्छिक' },
  voice: { ja: '声:', en: 'Voice:', zh: '声音：', fr: 'Voix :', de: 'Stimme:', es: 'Voz:', it: 'Voce:', pt: 'Voz:', ru: 'Голос:', ar: 'الصوت:', hi: 'आवाज़:' },
  voiceF: { ja: '女', en: 'F', zh: '女', fr: 'F', de: 'F', es: 'F', it: 'F', pt: 'F', ru: 'Ж', ar: 'أنثى', hi: 'स्त्री' },
  voiceM: { ja: '男', en: 'M', zh: '男', fr: 'H', de: 'M', es: 'M', it: 'M', pt: 'M', ru: 'М', ar: 'ذكر', hi: 'पुरुष' },
  voiceFTitle: { ja: '女性の声を優先', en: 'Prefer a female voice', zh: '优先女声', fr: 'Voix féminine de préférence', de: 'Weibliche Stimme bevorzugen', es: 'Preferir voz femenina', it: 'Preferisci voce femminile', pt: 'Preferir voz feminina', ru: 'Предпочитать женский голос', ar: 'تفضيل صوت أنثوي', hi: 'स्त्री की आवाज़ को प्राथमिकता' },
  voiceMTitle: { ja: '男性の声を優先', en: 'Prefer a male voice', zh: '优先男声', fr: 'Voix masculine de préférence', de: 'Männliche Stimme bevorzugen', es: 'Preferir voz masculina', it: 'Preferisci voce maschile', pt: 'Preferir voz masculina', ru: 'Предпочитать мужской голос', ar: 'تفضيل صوت ذكوري', hi: 'पुरुष की आवाज़ को प्राथमिकता' },
  statusQuery: { ja: '「{q}」に近い意味: {n} 件', en: 'Meanings matching “{q}”: {n}', zh: '与“{q}”相关的意义：{n} 个', fr: 'Sens liés à « {q} » : {n}', de: 'Bedeutungen zu „{q}“: {n}', es: 'Significados para «{q}»: {n}', it: 'Significati per «{q}»: {n}', pt: 'Significados para «{q}»: {n}', ru: 'Значения для «{q}»: {n}', ar: 'المعاني المطابقة لـ «{q}»: {n}', hi: '“{q}” से जुड़े अर्थ: {n}' },
  statusOne: { ja: '意味 {id}', en: 'Meaning {id}', zh: '意义 {id}', fr: 'Sens {id}', de: 'Bedeutung {id}', es: 'Significado {id}', it: 'Significato {id}', pt: 'Significado {id}', ru: 'Значение {id}', ar: 'المعنى {id}', hi: 'अर्थ {id}' },
  empty: { ja: '「{q}」に近い語は見つかりませんでした。', en: 'No words found for “{q}”.', zh: '没有找到与“{q}”相关的词。', fr: 'Aucun mot trouvé pour « {q} ».', de: 'Keine Wörter zu „{q}“ gefunden.', es: 'No se encontraron palabras para «{q}».', it: 'Nessuna parola trovata per «{q}».', pt: 'Nenhuma palavra encontrada para «{q}».', ru: 'По запросу «{q}» ничего не найдено.', ar: 'لم يُعثر على كلمات مطابقة لـ «{q}».', hi: '“{q}” के लिए कोई शब्द नहीं मिला।' },
  notFound: { ja: 'その意味は見つかりませんでした。', en: 'That meaning was not found.', zh: '没有找到该意义。', fr: 'Ce sens est introuvable.', de: 'Diese Bedeutung wurde nicht gefunden.', es: 'No se encontró ese significado.', it: 'Significato non trovato.', pt: 'Esse significado não foi encontrado.', ru: 'Такое значение не найдено.', ar: 'لم يُعثر على هذا المعنى.', hi: 'यह अर्थ नहीं मिला।' },
  loading: { ja: '読み込み中…', en: 'Loading…', zh: '加载中…', fr: 'Chargement…', de: 'Wird geladen…', es: 'Cargando…', it: 'Caricamento…', pt: 'A carregar…', ru: 'Загрузка…', ar: 'جارٍ التحميل…', hi: 'लोड हो रहा है…' },
  loadError: { ja: 'データを読み込めませんでした。再読み込みしてください。', en: 'Could not load the data. Please reload.', zh: '无法加载数据，请刷新页面。', fr: 'Impossible de charger les données. Rechargez la page.', de: 'Die Daten konnten nicht geladen werden. Bitte neu laden.', es: 'No se pudieron cargar los datos. Recarga la página.', it: 'Impossibile caricare i dati. Ricarica la pagina.', pt: 'Não foi possível carregar os dados. Recarregue a página.', ru: 'Не удалось загрузить данные. Обновите страницу.', ar: 'تعذّر تحميل البيانات. أعد تحميل الصفحة.', hi: 'डेटा लोड नहीं हो सका। पेज दोबारा लोड करें।' },
  more: { ja: 'もっと見る（残り {n}）', en: 'Show more ({n} left)', zh: '显示更多（还有 {n}）', fr: 'Voir plus ({n} restants)', de: 'Mehr anzeigen ({n} übrig)', es: 'Ver más (quedan {n})', it: 'Mostra altro (altri {n})', pt: 'Ver mais (faltam {n})', ru: 'Показать ещё (осталось {n})', ar: 'عرض المزيد (المتبقي {n})', hi: 'और दिखाएँ ({n} शेष)' },
  kindOf: { ja: '上位概念', en: 'kind of', zh: '上位概念', fr: 'sorte de', de: 'Art von', es: 'tipo de', it: 'tipo di', pt: 'tipo de', ru: 'вид', ar: 'نوع من', hi: 'प्रकार' },
  def: { ja: '定義', en: 'definition', zh: '定义', fr: 'définition', de: 'Definition', es: 'definición', it: 'definizione', pt: 'definição', ru: 'определение', ar: 'التعريف', hi: 'परिभाषा' },
  exl: { ja: '例文', en: 'example', zh: '例句', fr: 'exemple', de: 'Beispiel', es: 'ejemplo', it: 'esempio', pt: 'exemplo', ru: 'пример', ar: 'مثال', hi: 'उदाहरण' },
  noDef: { ja: '定義なし', en: 'no definition yet', zh: '暂无定义', fr: 'pas encore de définition', de: 'noch keine Definition', es: 'aún sin definición', it: 'ancora nessuna definizione', pt: 'ainda sem definição', ru: 'определения пока нет', ar: 'لا يوجد تعريف بعد', hi: 'अभी परिभाषा नहीं' },
  plural: { ja: '複数:', en: 'plural:', zh: '复数：', fr: 'pluriel :', de: 'Plural:', es: 'plural:', it: 'plurale:', pt: 'plural:', ru: 'мн. ч.:', ar: 'الجمع:', hi: 'बहुवचन:' },
  noWord: { ja: 'この意味にあたる語なし', en: 'no word for this meaning', zh: '没有对应此意义的词', fr: 'pas de mot pour ce sens', de: 'kein Wort für diese Bedeutung', es: 'sin palabra para este significado', it: 'nessuna parola per questo significato', pt: 'sem palavra para este significado', ru: 'нет слова для этого значения', ar: 'لا توجد كلمة بهذا المعنى', hi: 'इस अर्थ का कोई शब्द नहीं' },
  noSame: { ja: '（{lang} に同じ意味の語なし）', en: '(no equivalent in {lang})', zh: '（{lang}中没有相同意义的词）', fr: '(pas d’équivalent en {lang})', de: '(kein Äquivalent: {lang})', es: '(sin equivalente en {lang})', it: '(nessun equivalente in {lang})', pt: '(sem equivalente em {lang})', ru: '(нет эквивалента: {lang})', ar: '(لا مقابل في {lang})', hi: '({lang} में समान अर्थ का शब्द नहीं)' },
  fbWord: { ja: '他言語の語（{lang}）', en: 'word in {lang}', zh: '{lang}的词', fr: 'mot en {lang}', de: 'Wort auf {lang}', es: 'palabra en {lang}', it: 'parola in {lang}', pt: 'palavra em {lang}', ru: 'слово на {lang}', ar: 'كلمة بلغة {lang}', hi: '{lang} का शब्द' },
  fbGloss: { ja: '他言語の定義（{lang}）', en: 'definition in {lang}', zh: '{lang}的定义', fr: 'définition en {lang}', de: 'Definition auf {lang}', es: 'definición en {lang}', it: 'definizione in {lang}', pt: 'definição em {lang}', ru: 'определение на {lang}', ar: 'تعريف بلغة {lang}', hi: '{lang} की परिभाषा' },
  fbExample: { ja: '他言語の例文（{lang}）', en: 'example in {lang}', zh: '{lang}的例句', fr: 'exemple en {lang}', de: 'Beispiel auf {lang}', es: 'ejemplo en {lang}', it: 'esempio in {lang}', pt: 'exemplo em {lang}', ru: 'пример на {lang}', ar: 'مثال بلغة {lang}', hi: '{lang} का उदाहरण' },
  unverified: { ja: '未検証', en: 'unverified', zh: '未验证', fr: 'non vérifié', de: 'ungeprüft', es: 'sin verificar', it: 'non verificato', pt: 'não verificado', ru: 'не проверено', ar: 'لم يُتحقق', hi: 'असत्यापित' },
  unverifiedTitle: { ja: '語・性の根拠がまだそろっていない', en: 'The word or gender is not yet confirmed by independent sources', zh: '该词或性别尚无足够的独立依据', fr: 'Mot ou genre pas encore confirmé par des sources indépendantes', de: 'Wort oder Genus noch nicht durch unabhängige Quellen bestätigt', es: 'Palabra o género aún sin confirmar con fuentes independientes', it: 'Parola o genere non ancora confermati da fonti indipendenti', pt: 'Palavra ou género ainda não confirmados por fontes independentes', ru: 'Слово или род пока не подтверждены независимыми источниками', ar: 'الكلمة أو الجنس لم يُؤكَّدا بعد من مصادر مستقلة', hi: 'शब्द या लिंग की स्वतंत्र पुष्टि अभी नहीं हुई' },
  noGenderTitle: { ja: '性の区別なし', en: 'no gender distinction', zh: '无性的区分', fr: 'pas de distinction de genre', de: 'keine Genusunterscheidung', es: 'sin distinción de género', it: 'nessuna distinzione di genere', pt: 'sem distinção de género', ru: 'без различия рода', ar: 'لا تمييز في الجنس', hi: 'लिंग का भेद नहीं' },
  jumpTitle: { ja: 'この語は他に {n} つの意味に属する。押すとそれを出す', en: 'This word belongs to {n} other meaning(s). Click to see them', zh: '该词还属于另外 {n} 个意义，点击查看', fr: 'Ce mot appartient à {n} autre(s) sens. Cliquez pour les voir', de: 'Dieses Wort gehört zu {n} weiteren Bedeutung(en). Klicken zum Anzeigen', es: 'Esta palabra pertenece a {n} significado(s) más. Haz clic para verlos', it: 'Questa parola appartiene ad altri {n} significati. Clicca per vederli', pt: 'Esta palavra pertence a mais {n} significado(s). Clique para os ver', ru: 'Это слово входит ещё в {n} знач. Нажмите, чтобы посмотреть', ar: 'تنتمي هذه الكلمة إلى {n} معنى آخر. اضغط لعرضها', hi: 'यह शब्द {n} और अर्थों में भी है। देखने के लिए दबाएँ' },
  speak: { ja: '読み上げ', en: 'Read aloud', zh: '朗读', fr: 'Lire à voix haute', de: 'Vorlesen', es: 'Leer en voz alta', it: 'Leggi ad alta voce', pt: 'Ler em voz alta', ru: 'Прочитать вслух', ar: 'قراءة بصوت عالٍ', hi: 'पढ़कर सुनाएँ' },
  copy: { ja: 'コピー', en: 'Copy', zh: '复制', fr: 'Copier', de: 'Kopieren', es: 'Copiar', it: 'Copia', pt: 'Copiar', ru: 'Копировать', ar: 'نسخ', hi: 'कॉपी' },
  // 凡例
  lgAbout: { ja: '辞典について', en: 'About', zh: '关于本词典', fr: 'À propos', de: 'Über das Wörterbuch', es: 'Acerca de', it: 'Informazioni', pt: 'Sobre', ru: 'О словаре', ar: 'حول القاموس', hi: 'शब्दकोश के बारे में' },
  lgAbout1: { ja: '意味を入口に、各言語の語・冠詞・性を引く。', en: 'Start from a meaning, then look up each language’s word, article and gender.', zh: '以意义为入口，查看各语言的词、冠词和性别。', fr: 'On part d’un sens pour trouver le mot, l’article et le genre dans chaque langue.', de: 'Von einer Bedeutung aus Wort, Artikel und Genus je Sprache nachschlagen.', es: 'Parte de un significado y consulta la palabra, el artículo y el género de cada idioma.', it: 'Si parte da un significato per trovare parola, articolo e genere in ogni lingua.', pt: 'Parta de um significado para ver a palavra, o artigo e o género em cada idioma.', ru: 'От значения — к слову, артиклю и роду в каждом языке.', ar: 'ابدأ من المعنى لتجد الكلمة وأداة التعريف والجنس في كل لغة.', hi: 'अर्थ से शुरू करें और हर भाषा का शब्द, उपपद और लिंग देखें।' },
  lgAbout2: { ja: '名詞のみを扱う。', en: 'Nouns only.', zh: '只收录名词。', fr: 'Noms uniquement.', de: 'Nur Substantive.', es: 'Solo sustantivos.', it: 'Solo nomi.', pt: 'Apenas substantivos.', ru: 'Только существительные.', ar: 'الأسماء فقط.', hi: 'केवल संज्ञाएँ।' },
  lgTier: { ja: '近さの読み方', en: 'Reading closeness', zh: '相近程度', fr: 'Proximité', de: 'Nähe', es: 'Cercanía', it: 'Vicinanza', pt: 'Proximidade', ru: 'Близость', ar: 'درجة القرب', hi: 'निकटता' },
  same: { ja: '同じ意味', en: 'same meaning', zh: '相同意义', fr: 'même sens', de: 'gleiche Bedeutung', es: 'mismo significado', it: 'stesso significato', pt: 'mesmo significado', ru: 'то же значение', ar: 'المعنى نفسه', hi: 'वही अर्थ' },
  near: { ja: '近い意味', en: 'near meaning', zh: '相近意义', fr: 'sens proche', de: 'nahe Bedeutung', es: 'significado cercano', it: 'significato vicino', pt: 'significado próximo', ru: 'близкое значение', ar: 'معنى قريب', hi: 'निकट का अर्थ' },
  related: { ja: 'ゆるく関連', en: 'loosely related', zh: '松散相关', fr: 'vaguement lié', de: 'lose verwandt', es: 'vagamente relacionado', it: 'vagamente correlato', pt: 'vagamente relacionado', ru: 'отдалённо связано', ar: 'علاقة بعيدة', hi: 'हल्का संबंध' },
  lgTierNote: { ja: '近さは3段階で示す。棒の太さ・長さ・色が段階を表す。', en: 'Closeness is shown in three steps: the bar’s thickness, length and colour tell them apart.', zh: '相近程度分三档，以线条的粗细、长度和颜色表示。', fr: 'La proximité est notée en trois degrés : épaisseur, longueur et couleur de la barre.', de: 'Die Nähe hat drei Stufen: Dicke, Länge und Farbe des Balkens zeigen sie an.', es: 'La cercanía tiene tres grados: el grosor, la longitud y el color de la barra.', it: 'La vicinanza ha tre gradi: spessore, lunghezza e colore della barra.', pt: 'A proximidade tem três níveis: espessura, comprimento e cor da barra.', ru: 'Близость показана тремя ступенями: толщиной, длиной и цветом полосы.', ar: 'يُعرض القرب بثلاث درجات: سمك الشريط وطوله ولونه.', hi: 'निकटता तीन स्तरों में दिखती है: पट्टी की मोटाई, लंबाई और रंग।' },
  lgGender: { ja: '性の記号', en: 'Gender symbols', zh: '性别符号', fr: 'Symboles du genre', de: 'Genus-Zeichen', es: 'Símbolos de género', it: 'Simboli del genere', pt: 'Símbolos de género', ru: 'Обозначения рода', ar: 'رموز الجنس', hi: 'लिंग के चिह्न' },
  gm: { ja: '男性', en: 'masculine', zh: '阳性', fr: 'masculin', de: 'maskulin', es: 'masculino', it: 'maschile', pt: 'masculino', ru: 'мужской', ar: 'مذكر', hi: 'पुल्लिंग' },
  gf: { ja: '女性', en: 'feminine', zh: '阴性', fr: 'féminin', de: 'feminin', es: 'femenino', it: 'femminile', pt: 'feminino', ru: 'женский', ar: 'مؤنث', hi: 'स्त्रीलिंग' },
  gn: { ja: '中性', en: 'neuter', zh: '中性', fr: 'neutre', de: 'neutral', es: 'neutro', it: 'neutro', pt: 'neutro', ru: 'средний', ar: 'محايد', hi: 'नपुंसकलिंग' },
  gmf: { ja: '通性（人を表す語など。男女どちらにも使う）', en: 'common (people nouns, used for either sex)', zh: '通性（指人的名词等，男女通用）', fr: 'commun (noms de personnes, pour les deux sexes)', de: 'gemeinsam (Personenbezeichnungen, für beide Geschlechter)', es: 'común (nombres de personas, para ambos sexos)', it: 'comune (nomi di persona, per entrambi i sessi)', pt: 'comum (nomes de pessoas, para ambos os sexos)', ru: 'общий (названия людей, для обоих полов)', ar: 'مشترك (أسماء الأشخاص، للجنسين)', hi: 'उभयलिंगी (व्यक्तिवाचक संज्ञाएँ, दोनों के लिए)' },
  gx: { ja: '区別なし（複数形など）', en: 'no distinction (plurals, etc.)', zh: '无区分（复数等）', fr: 'sans distinction (pluriels, etc.)', de: 'keine Unterscheidung (Plural usw.)', es: 'sin distinción (plurales, etc.)', it: 'nessuna distinzione (plurali, ecc.)', pt: 'sem distinção (plurais, etc.)', ru: 'без различия (мн. число и т. п.)', ar: 'بلا تمييز (الجمع وغيره)', hi: 'भेद नहीं (बहुवचन आदि)' },
  lgMarks: { ja: '印と札', en: 'Marks and tags', zh: '标记', fr: 'Marques', de: 'Zeichen', es: 'Marcas', it: 'Segni', pt: 'Marcas', ru: 'Пометки', ar: 'العلامات', hi: 'चिह्न' },
  lgMarkUnv: { ja: '語・性の根拠がまだそろっていない。', en: 'The word or gender is not yet backed by independent sources.', zh: '该词或性别的依据尚未齐备。', fr: 'Mot ou genre pas encore étayé par des sources indépendantes.', de: 'Wort oder Genus noch nicht durch unabhängige Quellen belegt.', es: 'Palabra o género aún sin respaldo de fuentes independientes.', it: 'Parola o genere non ancora supportati da fonti indipendenti.', pt: 'Palavra ou género ainda sem respaldo de fontes independentes.', ru: 'У слова или рода пока нет независимых подтверждений.', ar: 'الكلمة أو الجنس بلا سند مستقل بعد.', hi: 'शब्द या लिंग का स्वतंत्र आधार अभी नहीं है।' },
  lgMarkFb: { ja: '見る言語に定義がなく、英語で代用。', en: 'No text in the viewing language yet; English is shown instead.', zh: '所选语言尚无此内容，改用英语。', fr: 'Pas encore de texte dans la langue choisie ; l’anglais le remplace.', de: 'Noch kein Text in der gewählten Sprache; stattdessen Englisch.', es: 'Aún no hay texto en el idioma elegido; se usa el inglés.', it: 'Ancora nessun testo nella lingua scelta; si usa l’inglese.', pt: 'Ainda sem texto no idioma escolhido; usa-se o inglês.', ru: 'В выбранном языке текста пока нет; показан английский.', ar: 'لا نص بلغة العرض بعد؛ يُعرض بالإنجليزية.', hi: 'चुनी हुई भाषा में पाठ नहीं है; अंग्रेज़ी दिखाई गई है।' },
  lgMarkJump: { ja: '押すと、その語が属する他の意味を出す。', en: 'Click to show the other meanings that word belongs to.', zh: '点击可查看该词所属的其他意义。', fr: 'Cliquez pour voir les autres sens de ce mot.', de: 'Klicken, um die anderen Bedeutungen dieses Wortes zu sehen.', es: 'Haz clic para ver los demás significados de esa palabra.', it: 'Clicca per vedere gli altri significati di quella parola.', pt: 'Clique para ver os outros significados dessa palavra.', ru: 'Нажмите, чтобы увидеть другие значения этого слова.', ar: 'اضغط لعرض المعاني الأخرى لتلك الكلمة.', hi: 'दबाने पर उस शब्द के अन्य अर्थ दिखते हैं।' },
  lgKeys: { ja: '/ で検索、Esc で消す', en: 'Press / to search, Esc to clear', zh: '按 / 搜索，按 Esc 清除', fr: '/ pour chercher, Échap pour effacer', de: '/ zum Suchen, Esc zum Löschen', es: '/ para buscar, Esc para borrar', it: '/ per cercare, Esc per cancellare', pt: '/ para pesquisar, Esc para limpar', ru: '/ — поиск, Esc — очистить', ar: '/ للبحث، Esc للمسح', hi: '/ से खोजें, Esc से मिटाएँ' },
  lgShortcuts: { ja: '操作', en: 'Keys', zh: '操作', fr: 'Touches', de: 'Tasten', es: 'Teclas', it: 'Tasti', pt: 'Teclas', ru: 'Клавиши', ar: 'المفاتيح', hi: 'कुंजियाँ' },
};

// 分野（meaning.schema.json の domain）の表示名
export const DOMAIN = {
  body: { ja: '身体', en: 'body', zh: '身体', fr: 'corps', de: 'Körper', es: 'cuerpo', it: 'corpo', pt: 'corpo', ru: 'тело', ar: 'الجسد', hi: 'शरीर' },
  person: { ja: '人', en: 'people', zh: '人', fr: 'personnes', de: 'Menschen', es: 'personas', it: 'persone', pt: 'pessoas', ru: 'люди', ar: 'الناس', hi: 'लोग' },
  food: { ja: '食べ物', en: 'food', zh: '食物', fr: 'nourriture', de: 'Essen', es: 'comida', it: 'cibo', pt: 'comida', ru: 'еда', ar: 'الطعام', hi: 'भोजन' },
  nature: { ja: '自然', en: 'nature', zh: '自然', fr: 'nature', de: 'Natur', es: 'naturaleza', it: 'natura', pt: 'natureza', ru: 'природа', ar: 'الطبيعة', hi: 'प्रकृति' },
  time: { ja: '時間', en: 'time', zh: '时间', fr: 'temps', de: 'Zeit', es: 'tiempo', it: 'tempo', pt: 'tempo', ru: 'время', ar: 'الزمن', hi: 'समय' },
  place: { ja: '場所', en: 'places', zh: '地点', fr: 'lieux', de: 'Orte', es: 'lugares', it: 'luoghi', pt: 'lugares', ru: 'места', ar: 'الأماكن', hi: 'स्थान' },
  object: { ja: '物', en: 'objects', zh: '物品', fr: 'objets', de: 'Dinge', es: 'objetos', it: 'oggetti', pt: 'objetos', ru: 'предметы', ar: 'الأشياء', hi: 'वस्तुएँ' },
  animal: { ja: '動物', en: 'animals', zh: '动物', fr: 'animaux', de: 'Tiere', es: 'animales', it: 'animali', pt: 'animais', ru: 'животные', ar: 'الحيوان', hi: 'जानवर' },
  emotion: { ja: '感情', en: 'emotions', zh: '情感', fr: 'émotions', de: 'Gefühle', es: 'emociones', it: 'emozioni', pt: 'emoções', ru: 'чувства', ar: 'المشاعر', hi: 'भावनाएँ' },
  abstract: { ja: '抽象', en: 'abstract', zh: '抽象', fr: 'abstrait', de: 'Abstraktes', es: 'abstracto', it: 'astratto', pt: 'abstrato', ru: 'абстрактное', ar: 'المجرّد', hi: 'अमूर्त' },
  culture: { ja: '文化', en: 'culture', zh: '文化', fr: 'culture', de: 'Kultur', es: 'cultura', it: 'cultura', pt: 'cultura', ru: 'культура', ar: 'الثقافة', hi: 'संस्कृति' },
  tech: { ja: '技術', en: 'technology', zh: '技术', fr: 'technique', de: 'Technik', es: 'tecnología', it: 'tecnologia', pt: 'tecnologia', ru: 'техника', ar: 'التقنية', hi: 'तकनीक' },
  economy: { ja: '経済', en: 'economy', zh: '经济', fr: 'économie', de: 'Wirtschaft', es: 'economía', it: 'economia', pt: 'economia', ru: 'экономика', ar: 'الاقتصاد', hi: 'अर्थव्यवस्था' },
};

export const BCP47 = { en: 'en-US', ja: 'ja-JP', zh: 'zh-CN', fr: 'fr-FR', de: 'de-DE', es: 'es-ES', it: 'it-IT', pt: 'pt-PT', ru: 'ru-RU', ar: 'ar-SA', hi: 'hi-IN' };

export function makeT(lang) {
  return (key, vars) => {
    const row = T[key];
    let s = (row && (row[lang] ?? row[FALLBACK_LANG])) || key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split('{' + k + '}').join(v);
    return s;
  };
}
