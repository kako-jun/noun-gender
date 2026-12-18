// UI の文言（11言語）。ブランド名 "Noun Gender" は全言語で同じ。
// 語・定義・例文などの「データ」はここに置かない（meanings.json が持つ）。ここは画面の部品の文言だけ。
// 言語の自称（言語切替の表示名）。言語を足すときはここと T・DOMAIN・BCP47 に足す。並びが切替の並びになる。
export const LANG_NAMES = { en: 'English', ja: '日本語', zh: '中文', fr: 'Français', de: 'Deutsch', es: 'Español', it: 'Italiano', pt: 'Português', ru: 'Русский', ar: 'العربية', hi: 'हिन्दी' };
// 文言・データが準備済みの全言語
export const UI_LANGS = Object.keys(LANG_NAMES);
// 実際に選べる（公開する）言語。ここに足すだけで、切替・初期言語・保存値の判定が追従する。
// 他の言語は準備済みのまま非公開（?ui=all を付けた URL でだけ全言語が選べる。検査用）。
export const PUBLIC_UI_LANGS = ['en', 'ja'];
// 辞書言語（チップ・語の行）の並び。ここ1か所が正本。UI言語を変えても並びは変えない。先頭（en）は「すべて解除」で残る言語
export const DICT_LANG_ORDER = ['en', 'ja', 'zh', 'fr', 'de', 'es', 'it', 'pt', 'ru', 'ar', 'hi'];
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
  dictSelAll: { ja: 'すべて選択', en: 'All on', zh: '全选', fr: 'Tout activer', de: 'Alle an', es: 'Activar todo', it: 'Attiva tutto', pt: 'Ativar tudo', ru: 'Включить все', ar: 'تفعيل الكل', hi: 'सभी चालू' },
  dictReset: { ja: 'すべて解除', en: 'Reset to English', zh: '重置为英语', fr: 'Revenir à l’anglais', de: 'Auf Englisch zurücksetzen', es: 'Solo inglés', it: 'Solo inglese', pt: 'Só inglês', ru: 'Сбросить до английского', ar: 'الإنجليزية فقط', hi: 'केवल अंग्रेज़ी' },
  clear: { ja: '入力を消す', en: 'Clear search', zh: '清除输入', fr: 'Effacer la recherche', de: 'Eingabe löschen', es: 'Borrar búsqueda', it: 'Cancella ricerca', pt: 'Limpar pesquisa', ru: 'Очистить поиск', ar: 'مسح البحث', hi: 'खोज मिटाएँ' },
  back: { ja: '戻る', en: 'Back', zh: '返回', fr: 'Retour', de: 'Zurück', es: 'Atrás', it: 'Indietro', pt: 'Voltar', ru: 'Назад', ar: 'رجوع', hi: 'वापस' },
  statM: { ja: '意味 {n}', en: '{n} meanings', zh: '意义 {n}', fr: '{n} sens', de: '{n} Bedeutungen', es: '{n} significados', it: '{n} significati', pt: '{n} significados', ru: 'Значений: {n}', ar: '{n} معنى', hi: '{n} अर्थ' },
  statW: { ja: '語 {n}', en: '{n} words', zh: '词 {n}', fr: '{n} mots', de: '{n} Wörter', es: '{n} palabras', it: '{n} parole', pt: '{n} palavras', ru: 'Слов: {n}', ar: '{n} كلمة', hi: '{n} शब्द' },
  updated: { ja: '最終更新', en: 'Updated', zh: '最后更新', fr: 'Mis à jour', de: 'Aktualisiert', es: 'Actualizado', it: 'Aggiornato', pt: 'Atualizado', ru: 'Обновлено', ar: 'آخر تحديث', hi: 'अंतिम अपडेट' },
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
  share: { ja: '共有', en: 'Share' },
  favAdd: { ja: '覚えたい', en: 'Save' },
  favOn: { ja: '覚えた（解除）', en: 'Saved' },
  favOnTitle: { ja: '覚えた（押すと解除）', en: 'Saved (click to remove)' },
  favList: { ja: '覚えたい {n}', en: 'Saved {n}' },
  statusFav: { ja: '覚えたい意味: {n} 件', en: 'Saved meanings: {n}' },
  favEmpty: { ja: 'まだありません。意味の見出しの星を押すと、ここに集まります。', en: 'Nothing saved yet. Press the star in a meaning’s heading to collect it here.' },
  favOff: { ja: 'この環境ではブラウザに保存できないため、「覚えたい」は使えません。', en: 'This browser cannot store data here, so “Saved” is unavailable.' },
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
  noneGender: { ja: '性のある言語で、この語に性が無い・当てはまらない（複数形のみの語など）', en: 'This language has grammatical gender, but this word has none (e.g. plural-only nouns)', zh: '该语言有语法性，但此词没有性（如仅有复数的名词）', fr: 'Langue à genre grammatical, mais ce mot n’en a pas (ex. nom uniquement pluriel)', de: 'Sprache mit Genus, aber dieses Wort hat keins (z. B. nur im Plural)', es: 'Lengua con género, pero esta palabra no lo tiene (p. ej. solo plural)', it: 'Lingua con genere, ma questa parola non ne ha (es. solo plurale)', pt: 'Língua com género, mas esta palavra não tem (ex.: só plural)', ru: 'В языке есть род, но у этого слова его нет (например, только мн. число)', ar: 'اللغة فيها جنس نحوي لكن هذه الكلمة بلا جنس (مثل ما يرد بالجمع فقط)', hi: 'भाषा में लिंग है, पर इस शब्द का लिंग नहीं है (जैसे केवल बहुवचन वाले शब्द)' },
  nonePgender: { ja: '複数形には性の区別が無い', en: 'No gender distinction in the plural', zh: '复数没有性的区分', fr: 'Pas de distinction de genre au pluriel', de: 'Im Plural keine Genusunterscheidung', es: 'Sin distinción de género en plural', it: 'Nessuna distinzione di genere al plurale', pt: 'Sem distinção de género no plural', ru: 'Во множественном числе род не различается', ar: 'لا تمييز للجنس في الجمع', hi: 'बहुवचन में लिंग का भेद नहीं होता' },
  nonePlural: { ja: '複数形が無い（不可算名詞・複数形のみの語など）', en: 'No plural form (uncountable, plural-only, etc.)', zh: '没有复数形式（不可数名词、仅复数形等）', fr: 'Pas de forme plurielle (indénombrable, etc.)', de: 'Keine Pluralform (unzählbar, nur Plural usw.)', es: 'Sin forma plural (incontable, etc.)', it: 'Nessuna forma plurale (non numerabile, ecc.)', pt: 'Sem forma plural (incontável, etc.)', ru: 'Нет формы множественного числа (неисчисляемое и т. п.)', ar: 'لا صيغة جمع (غير معدود وغيره)', hi: 'बहुवचन रूप नहीं है (अगणनीय आदि)' },
  noneArticle: { ja: '冠詞が無い', en: 'No article', zh: '没有冠词', fr: 'Pas d’article', de: 'Kein Artikel', es: 'Sin artículo', it: 'Nessun articolo', pt: 'Sem artigo', ru: 'Нет артикля', ar: 'بلا أداة تعريف', hi: 'कोई उपपद नहीं' },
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
  gx: { ja: '— 値が無い・当てはまらない（タップで理由）。空白＝その言語に無い概念', en: '— no value / not applicable (tap for the reason). Blank = the language has no such concept', zh: '— 无值／不适用（点按查看原因）。空白＝该语言没有此概念', fr: '— pas de valeur / sans objet (touchez pour la raison). Vide = concept absent de la langue', de: '— kein Wert / nicht zutreffend (antippen für den Grund). Leer = das Konzept gibt es in der Sprache nicht', es: '— sin valor / no aplicable (toca para ver el motivo). En blanco = la lengua no tiene ese concepto', it: '— nessun valore / non applicabile (tocca per il motivo). Vuoto = la lingua non ha questo concetto', pt: '— sem valor / não aplicável (toque para ver o motivo). Vazio = a língua não tem esse conceito', ru: '— нет значения / не применимо (нажмите, чтобы узнать причину). Пусто = в языке нет такого понятия', ar: '— لا قيمة / لا ينطبق (المس لمعرفة السبب). فارغ = اللغة لا تعرف هذا المفهوم', hi: '— कोई मान नहीं / लागू नहीं (कारण के लिए छुएँ)। खाली = उस भाषा में यह अवधारणा नहीं है' },
  lgMarks: { ja: '印と札', en: 'Marks and tags', zh: '标记', fr: 'Marques', de: 'Zeichen', es: 'Marcas', it: 'Segni', pt: 'Marcas', ru: 'Пометки', ar: 'العلامات', hi: 'चिह्न' },
  lgMarkUnv: { ja: '語・性の根拠がまだそろっていない。', en: 'The word or gender is not yet backed by independent sources.', zh: '该词或性别的依据尚未齐备。', fr: 'Mot ou genre pas encore étayé par des sources indépendantes.', de: 'Wort oder Genus noch nicht durch unabhängige Quellen belegt.', es: 'Palabra o género aún sin respaldo de fuentes independientes.', it: 'Parola o genere non ancora supportati da fonti indipendenti.', pt: 'Palavra ou género ainda sem respaldo de fontes independentes.', ru: 'У слова или рода пока нет независимых подтверждений.', ar: 'الكلمة أو الجنس بلا سند مستقل بعد.', hi: 'शब्द या लिंग का स्वतंत्र आधार अभी नहीं है।' },
  lgMarkFb: { ja: '見る言語に定義がなく、英語で代用。', en: 'No text in the viewing language yet; English is shown instead.', zh: '所选语言尚无此内容，改用英语。', fr: 'Pas encore de texte dans la langue choisie ; l’anglais le remplace.', de: 'Noch kein Text in der gewählten Sprache; stattdessen Englisch.', es: 'Aún no hay texto en el idioma elegido; se usa el inglés.', it: 'Ancora nessun testo nella lingua scelta; si usa l’inglese.', pt: 'Ainda sem texto no idioma escolhido; usa-se o inglês.', ru: 'В выбранном языке текста пока нет; показан английский.', ar: 'لا نص بلغة العرض بعد؛ يُعرض بالإنجليزية.', hi: 'चुनी हुई भाषा में पाठ नहीं है; अंग्रेज़ी दिखाई गई है।' },
  lgMarkJump: { ja: '押すと、その語が属する他の意味を出す。', en: 'Click to show the other meanings that word belongs to.', zh: '点击可查看该词所属的其他意义。', fr: 'Cliquez pour voir les autres sens de ce mot.', de: 'Klicken, um die anderen Bedeutungen dieses Wortes zu sehen.', es: 'Haz clic para ver los demás significados de esa palabra.', it: 'Clicca per vedere gli altri significati di quella parola.', pt: 'Clique para ver os outros significados dessa palavra.', ru: 'Нажмите, чтобы увидеть другие значения этого слова.', ar: 'اضغط لعرض المعاني الأخرى لتلك الكلمة.', hi: 'दबाने पर उस शब्द के अन्य अर्थ दिखते हैं।' },
  lgKeys: { ja: '/ で検索、Esc で消す', en: 'Press / to search, Esc to clear', zh: '按 / 搜索，按 Esc 清除', fr: '/ pour chercher, Échap pour effacer', de: '/ zum Suchen, Esc zum Löschen', es: '/ para buscar, Esc para borrar', it: '/ per cercare, Esc per cancellare', pt: '/ para pesquisar, Esc para limpar', ru: '/ — поиск, Esc — очистить', ar: '/ للبحث، Esc للمسح', hi: '/ से खोजें, Esc से मिटाएँ' },
  lgShortcuts: { ja: '操作', en: 'Keys', zh: '操作', fr: 'Touches', de: 'Tasten', es: 'Teclas', it: 'Tasti', pt: 'Teclas', ru: 'Клавиши', ar: 'المفاتيح', hi: 'कुंजियाँ' },
  // クイズ（#/quiz。ja・en。他の言語は en に落ちる）。{n} {total} {best} {lang} {w} {list} は呼び出し側が置き換える
  quizLink: { ja: 'クイズ', en: 'Quiz' },
  quizTitle: { ja: '名詞の性当てクイズ', en: 'Gender quiz' },
  quizLead: { ja: '語の性を当てる。1問ごとに、答えた直後にその場で正解が出る。', en: 'Guess the gender of the word. After each answer, the result shows right away.' },
  quizLangs: { ja: '出題言語:', en: 'Languages:' },
  quizLangsAll: { ja: 'すべて選択', en: 'All on' },
  quizLangsReset: { ja: 'すべて解除', en: 'Reset to first' },
  quizProgress: { ja: '第 {n} 問 / {total}', en: 'Question {n} of {total}' },
  quizStreak: { ja: '連続正解 {n}', en: 'Streak {n}' },
  quizBest: { ja: '自己ベスト {n}', en: 'Best {n}' },
  quizAsk: { ja: '{lang}の名詞の性は？', en: 'What is the gender of this {lang} noun?' },
  quizRight: { ja: '正解', en: 'Correct' },
  quizWrong: { ja: '不正解', en: 'Wrong' },
  quizYours: { ja: 'あなたの答え', en: 'Your answer' },
  quizAnswer: { ja: '正解', en: 'Answer' },
  quizEvidence: { ja: '根拠', en: 'Evidence' },
  evKaikki: { ja: 'Wiktionary（外部の辞書データ）', en: 'Wiktionary (external dictionary data)' },
  evClaude: { ja: 'Claude（AIの判定）', en: 'Claude (AI judgement)' },
  evCodex: { ja: 'Codex（別会社のAIの判定）', en: 'Codex (AI judgement, another company)' },
  quizCard: { ja: 'この意味のカードを見る', en: 'See this meaning’s card' },
  quizNext: { ja: '次へ', en: 'Next' },
  quizFinish: { ja: '結果を見る', en: 'See results' },
  quizKeys: { ja: 'キー: m・f・n で答える、Enter で次へ', en: 'Keys: m, f, n to answer, Enter for next' },
  quizOver: { ja: '結果', en: 'Results' },
  quizScore: { ja: '{n} / {total} 問正解', en: '{n} of {total} correct' },
  quizPerfect: { ja: '全問正解です。', en: 'Every answer was right.' },
  quizReview: { ja: '間違えた語（復習）', en: 'Words you missed (review)' },
  quizAgain: { ja: 'もう一度', en: 'Play again' },
  quizQuit: { ja: 'やめる', en: 'Quit' },
  quizNone: { ja: '出題できる語がありません。', en: 'No words to ask.' },
  quizSaveOff: { ja: 'この環境ではブラウザに保存できないため、設定と自己ベストは保存されない。', en: 'This browser cannot store data here, so settings and your best score are not saved.' },
  quizTitleTab: { ja: 'クイズ', en: 'Quiz' },
  // テーマ（ライト・自動・ダーク。ja・en。他の言語は en に落ちる）
  themeLbl: { ja: 'テーマ', en: 'Theme' },
  themeLight: { ja: 'ライト', en: 'Light' },
  themeAuto: { ja: '自動（OS の設定に従う）', en: 'Auto (follow the system setting)' },
  themeDark: { ja: 'ダーク', en: 'Dark' },
  // About ページ（ja・en。他の言語は en に落ちる）。{nl}=言語数 {nm}=意味数。段落は \n 区切り、**太字** 可
  aboutLink: { ja: 'このサイトについて', en: 'About' },
  aboutTitle: { ja: 'このサイトについて', en: 'About this site' },
  aboutWhatH: { ja: 'なんのサイト', en: 'What this is' },
  aboutWhat: {
    ja: '意味から引く、名詞の性の辞典。ひとつの意味（たとえば「喜び」）に対して、{nl}言語それぞれの語・冠詞・性を並べて見せる。\n名詞に性のあるフランス語・ドイツ語・スペイン語などで、同じ意味の語の性が言語ごとにどう違うかを、ひと目で比べられる。',
    en: 'A dictionary of noun gender, organized by meaning. For each meaning (say, “joy”) it lines up the word, article and gender in {nl} languages.\nIn French, German, Spanish and other languages with grammatical gender, you can see at a glance how the gender of words with the same meaning differs from language to language.',
  },
  aboutUseH: { ja: '使い方', en: 'How to use' },
  aboutUse: {
    ja: '**検索**: 上の欄に語を入れる。どの言語の語でも、定義の文でも当たる。「/」キーで検索欄に移れる。\n**辞書言語**: 検索欄の下のチップで、語の行に出す言語を選ぶ（UI言語とは別。検索はどの言語の語にも当たる）。\n**近さ**: 語ごとの棒と札が、その意味との近さを示す。太く長い棒ほど近い（同じ意味・近い意味・ゆるく関連）。\n**音声とコピー**: スピーカーのボタンで読み上げ（端末の音声を使う。女・男の声の優先も選べる）。コピーのボタンは語を冠詞つきで写す。\n**ランダム**: 適当な意味をひとつ開く。語の右の「+N」は、その語が他の N 個の意味にも属する印で、押すとそれらを出す。\n**覚えたい**: 意味の見出しの星で付け外し。検索欄の横の「覚えたい N」で一覧を開く。保存はこのブラウザの中だけ（サーバーには送らない）。\n**クイズ**: 検索欄の横の「クイズ」か、ページ下の「クイズ」から。語の性（m・f・n）を当てる10問1セットで、答えた直後にその場で正解と根拠が出る。出題言語は選べる。\n**テーマ**: 右上の3つのボタン（太陽=ライト・半円=自動で OS の設定に従う・月=ダーク）で明るさを切り替える。選択はこのブラウザの中に保存される。\n**戻る**: 左上の「戻る」か Esc キー。',
    en: '**Search**: type a word in the box above. Words in any language match, and so do definitions. Press “/” to jump to the box.\n**Dictionary languages**: the chips under the box choose which languages appear in each card’s rows (separate from the UI language; search matches words in every language).\n**Closeness**: the bar and tag next to each word show how close it is to the meaning. A thicker, longer bar is closer (same meaning, near meaning, loosely related).\n**Audio and copy**: the speaker button reads a word aloud (using your device’s voices; you can prefer a female or male voice). The copy button copies the word with its article.\n**Random**: opens a meaning at random. The “+N” after a word means it belongs to N other meanings; click it to see them.\n**Save**: the star in a meaning’s heading saves or unsaves it; “Saved N” next to the search box opens the list. Kept only in this browser (nothing is sent to a server).\n**Quiz**: “Quiz” beside the search box or at the foot of the page. Ten words per set: guess the gender (m, f, n) and the answer and its evidence appear right after each one. You can choose the languages.\n**Theme**: the three buttons at the top right (sun = light, half circle = auto, following your system setting, moon = dark) switch the look. Your choice is kept only in this browser.\n**Back**: the Back button at the top left, or the Esc key.',
  },
  aboutColorH: { ja: '性の色と記号', en: 'Colours and marks' },
  aboutColor: {
    ja: '男性は青、女性はマゼンタ、中性は緑。通性（mf）と「—」は色をつけず墨のまま。\n**空白**は、その言語にそもそもその概念（性・冠詞・複数形）が無いこと。「**—**」は概念はあるが、この語には値が無い・当てはまらないこと（複数形のみの語、複数形では性の区別が無い、など。タップで理由が出る）。',
    en: 'Masculine is blue, feminine is magenta, neuter is green. Common gender (mf) and “—” have no colour and stay plain ink.\n**Blank** means the language has no such concept at all (gender, article or plural). “**—**” means the concept exists but this word has no value for it or it does not apply (plural-only words, no gender distinction in the plural, and so on; tap for the reason).',
  },
  aboutDataH: { ja: 'データと確かさ', en: 'How the data is made' },
  aboutData: {
    ja: '語と性は、まず外部の辞書データ（Wiktionary）から取る。取れなかった語だけ、別の確認（AI の判定を、別会社のモデルでも行って突き合わせる）で補う。\n根拠が十分にそろわない語には「未検証」の判子がつく。判子のない語も、誤りがゼロとは言い切れない。\n定義・例文・挿絵は、AI の助けを借りて作っている。',
    en: 'Words and genders come first from external dictionary data (Wiktionary). Only the words it could not provide are filled in by a separate check (an AI judgement, cross-checked with a model from another company).\nWords whose evidence is not yet sufficient carry an “unverified” stamp. Words without the stamp are not guaranteed to be error-free either.\nDefinitions, examples and illustrations are made with the help of AI.',
  },
  aboutLimitH: { ja: '制約', en: 'Limits' },
  aboutLimit: {
    ja: '名詞のみを扱う。複数形でしか使わない語や数えられない語は、複数形や性の欄が「—」になる。冠詞のない言語（英語・日本語・中国語・ロシア語・ヒンディー語）は冠詞の欄が空白。\nいまの意味は{nm}件で、増やしている途中。教育目的のもので、正確さは保証できない。大事な場面では自分で確かめてほしい。',
    en: 'Nouns only. Plural-only or uncountable words show “—” in the plural and gender slots. Languages without articles (English, Japanese, Chinese, Russian, Hindi) leave the article slot blank.\nThere are {nm} meanings so far, and more are being added. This is for learning; accuracy is not guaranteed, so please check for yourself when it matters.',
  },
  aboutSrcH: { ja: '出典', en: 'Sources' },
  aboutSrc: {
    ja: '語・性のデータには、Wiktionary（CC BY-SA 4.0）由来のものを使い、加工している。',
    en: 'Word and gender data is derived from Wiktionary (CC BY-SA 4.0), with modifications.',
  },
  aboutAuthH: { ja: '作者', en: 'Author' },
  aboutAuth: { ja: '作者は kako-jun。オープンソースで、指摘・提案は GitHub へ。', en: 'By kako-jun. Open source; issues and suggestions are welcome on GitHub.' },
  aboutRepo: { ja: 'GitHub のリポジトリ', en: 'Repository on GitHub' },
  aboutSite: { ja: '作者のサイト', en: 'Author’s site' },
  aboutSponsor: { ja: 'GitHub Sponsors で支援', en: 'Support on GitHub Sponsors' },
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
