"""9 つの意味に、全表示言語の定義文・例文を足す（一度きりの編集用。データは index.html に入る）。
例文の ** ** は、その意味の見出し語（強調表示）。zh/ru/ar/hi は自信が低いので verified:false。"""
import re, json, sys
P = sys.argv[1]
s = open(P, encoding='utf-8').read()
m = re.search(r'(id="data" type="application/json">\n)(.*?)(\n</script>)', s, re.S)
d = json.loads(m.group(2))
UNV = {'zh', 'ru', 'ar', 'hi'}
EX = {
 'm01': dict(ja='彼女の顔は**喜び**にあふれていた。', en='Her face was full of **joy**.', zh='听到好消息，她的脸上洋溢着**喜悦**。',
  fr='**La joie** se lisait sur son visage.', de='**Die Freude** war ihr deutlich anzusehen.', es='**La alegría** se notaba en toda su cara.',
  it='**La gioia** le illuminava tutto il viso.', pt='**A alegria** estava estampada no rosto dela.', ru='Её лицо светилось от **радости**.',
  ar='ظهر **الفرح** على وجهها عندما رأت أصدقاءها.', hi='उसके चेहरे पर **खुशी** साफ़ दिख रही थी।'),
 'm02': dict(ja='転んで**腕**を骨折してしまった。', en='She broke her **arm**.', zh='他摔倒时伤到了右**手臂**。',
  fr='Il s’est cassé **le bras** en tombant.', de='Er hat sich beim Sturz **den Arm** gebrochen.', es='Se cayó y se rompió **el brazo**.',
  it='Si è rotto **il braccio** cadendo dalle scale.', pt='Ele caiu e quebrou **o braço**.', ru='Он упал и сломал **руку**.',
  ar='سقط الولد وكسر **ذراعه**.', hi='गिरने से उसकी **बाँह** टूट गई।'),
 'm03': dict(ja='川の**水**はとても冷たい。', en='The **water** in the river is very cold.', zh='河里的**水**非常凉。',
  fr='**L’eau** de la rivière est très froide.', de='**Das Wasser** im See ist sehr klar.', es='**El agua** del río está muy fría.',
  it='**L’acqua** del lago è limpida e fresca.', pt='**A água** do rio está muito fria.', ru='**Вода** в реке очень холодная.',
  ar='**الماء** في النهر بارد جدا.', hi='नदी का **पानी** बहुत ठंडा है।'),
 'm04': dict(ja='給料が**銀行**に振り込まれた。', en='I opened an account at the **bank**.', zh='我在**银行**开了一个账户。',
  fr='J’ai ouvert un compte à **la banque**.', de='Ich habe ein Konto bei **der Bank** eröffnet.', es='Abrí una cuenta en **el banco**.',
  it='Ho aperto un conto presso **la banca**.', pt='**O banco** abre às nove horas da manhã.', ru='Я открыл счёт в **банке**.',
  ar='فتحت حسابا في **البنك**.', hi='मैंने **बैंक** में खाता खोला।'),
 'm05': dict(ja='子どもたちは**川岸**で石を投げて遊んだ。', en='They picnicked on the river **bank**.', zh='孩子们在**河岸**边玩耍。',
  fr='Les enfants jouent sur **la rive** du fleuve.', de='**Das Ufer** des Flusses ist mit Gras bewachsen.', es='**La orilla** del río estaba llena de flores.',
  it='**La riva** del fiume era coperta d’erba.', pt='**A margem** do rio estava cheia de flores.', ru='Дети играли на **берегу** реки.',
  ar='جلس الأطفال على **ضفة** النهر.', hi='बच्चे नदी के **किनारे** खेल रहे थे।'),
 'm06': dict(ja='家の**鍵**をなくしてしまった。', en='I lost my house **key**.', zh='我把家里的**钥匙**弄丢了。',
  fr='J’ai perdu **la clé** de la maison.', de='Ich habe **den Schlüssel** verloren.', es='He perdido **la llave** de casa.',
  it='Ho perso **la chiave** di casa.', pt='Perdi **a chave** de casa.', ru='Я потерял **ключ** от дома.',
  ar='أضعت **مفتاح** البيت.', hi='मैंने घर की **चाबी** खो दी।'),
 'm07': dict(ja='言論の**自由**は大切な権利だ。', en='**Freedom** of speech is a basic right.', zh='**自由**是每个人的基本权利。',
  fr='**La liberté** de la presse est un droit fondamental.', de='**Die Freiheit** der Presse ist ein Grundrecht.', es='**La libertad** de expresión es un derecho básico.',
  it='**La libertà** di parola è un diritto fondamentale.', pt='**A liberdade** de expressão é um direito básico.', ru='**Свобода** слова — основное право человека.',
  ar='**الحرية** حق أساسي لكل إنسان.', hi='**आज़ादी** हर इंसान का बुनियादी हक़ है।'),
 'm08': dict(ja='母の**愛**は何よりも深い。', en='A mother’s **love** is endless.', zh='母亲的**爱**是无私的。',
  fr='**L’amour** d’une mère est sans limite.', de='**Die Liebe** einer Mutter kennt keine Grenzen.', es='**El amor** de una madre no tiene límites.',
  it='**L’amore** di una madre non ha confini.', pt='**O amor** de uma mãe não tem limites.', ru='**Любовь** матери не знает границ.',
  ar='**حب** الأم لا حدود له.', hi='माँ का **प्यार** सबसे गहरा होता है।'),
 'm09': dict(ja='**快楽**ばかり追うと身を滅ぼす。', en='He took **pleasure** in a good meal.', zh='他从美食中享受**快乐**。',
  fr='Il savoure **le plaisir** d’un bon repas.', de='Er genoss **das Vergnügen** eines guten Essens.', es='Disfruta **el placer** de una buena comida.',
  it='Gode **il piacere** di un buon pasto.', pt='Ele sente **o prazer** de uma boa refeição.', ru='Он получает **удовольствие** от хорошей еды.',
  ar='يجد **متعة** كبيرة في الطعام الجيد.', hi='वह अच्छे खाने का **आनंद** लेता है।'),
}
GL = {
 'm01': dict(de='Ein starkes Gefühl von Glück und Zufriedenheit.', es='Sentimiento intenso de felicidad.', it='Sentimento di grande felicità.', pt='Sentimento de grande felicidade.', ru='Чувство большого счастья и душевного подъёма.', zh='因幸福或满足而产生的强烈愉快感觉。', ar='شعور قوي بالسعادة والبهجة.', hi='बहुत ख़ुश होने की गहरी भावना।'),
 'm02': dict(de='Der Körperteil von der Schulter bis zur Hand.', es='Parte del cuerpo que va del hombro a la mano.', it='Parte del corpo dalla spalla alla mano.', pt='Parte do corpo que vai do ombro à mão.', ru='Часть тела от плеча до кисти.', zh='人体从肩膀到手腕的部分。', ar='جزء الجسم الممتد من الكتف إلى اليد.', hi='कंधे से हाथ तक का शरीर का हिस्सा।'),
 'm03': dict(fr='liquide transparent qui tombe en pluie et remplit les rivières et les mers', de='Die klare Flüssigkeit, die als Regen fällt und Flüsse und Meere füllt.', es='Líquido transparente que cae como lluvia y llena ríos y mares.', it='Liquido trasparente che cade come pioggia e riempie fiumi e mari.', pt='Líquido transparente que cai como chuva e enche rios e mares.', ru='Прозрачная жидкость, которая выпадает дождём и наполняет реки и моря.', zh='雨水、河流和海洋中透明的液体。', ar='سائل شفاف يهطل مطرا ويملأ الأنهار والبحار.', hi='वह साफ़ तरल जो बारिश बनकर गिरता है और नदियों-समुद्रों को भरता है।'),
 'm04': dict(de='Eine Einrichtung, die Geld verwahrt und verleiht.', es='Entidad que guarda y presta dinero.', it='Istituto che custodisce e presta denaro.', pt='Instituição que guarda e empresta dinheiro.', ru='Учреждение, которое хранит деньги и выдаёт кредиты.', zh='保管并出借钱款的机构。', ar='مؤسسة تحفظ الأموال وتقرضها.', hi='वह संस्था जो पैसे जमा रखती और उधार देती है।'),
 'm05': dict(fr='terre qui borde une rivière ou un lac', de='Das Land am Rand eines Flusses oder Sees.', es='Tierra que bordea un río o un lago.', it='Terra lungo il bordo di un fiume o di un lago.', pt='Terra ao longo de um rio ou lago.', ru='Земля вдоль реки или озера.', zh='河流或湖泊边缘的陆地。', ar='الأرض الممتدة على جانب النهر أو البحيرة.', hi='नदी या झील के साथ-साथ की ज़मीन।'),
 'm06': dict(de='Ein kleines Metallstück, mit dem man ein Schloss auf- oder zuschließt.', es='Pequeño objeto de metal que abre o cierra una cerradura.', it='Piccolo oggetto di metallo che apre o chiude una serratura.', pt='Pequeno objeto de metal que abre ou fecha uma fechadura.', ru='Небольшой металлический предмет, которым открывают и запирают замок.', zh='用来开锁或锁门的小金属物件。', ar='قطعة معدنية صغيرة تفتح القفل وتغلقه.', hi='ताले को खोलने या बंद करने की छोटी धातु की चीज़।'),
 'm07': dict(ja='強いられることなく、自分で行動し、話し、選べる状態', fr='état de celui qui peut agir, parler et choisir sans contrainte', de='Der Zustand, ohne Zwang handeln, sprechen und wählen zu können.', es='Estado de quien puede actuar, hablar y elegir sin coacción.', it='Condizione di chi può agire, parlare e scegliere senza costrizioni.', pt='Estado de quem pode agir, falar e escolher sem coação.', ru='Состояние, когда можно действовать, говорить и выбирать без принуждения.', zh='不受强迫，可以自己行动、说话和选择的状态。', ar='حالة القدرة على الفعل والقول والاختيار دون إكراه.', hi='बिना किसी दबाव के कुछ करने, बोलने और चुनने की स्थिति।'),
 'm08': dict(fr='sentiment profond d’affection pour une personne ou une chose', de='Ein tiefes Gefühl der Zuneigung zu einem Menschen oder einer Sache.', es='Sentimiento profundo de afecto hacia una persona o cosa.', it='Sentimento profondo di affetto per una persona o una cosa.', pt='Sentimento profundo de afeto por uma pessoa ou coisa.', ru='Глубокое чувство привязанности к человеку или предмету.', zh='对人或事物的深厚感情。', ar='شعور عميق بالمودة تجاه شخص أو شيء.', hi='किसी व्यक्ति या चीज़ के प्रति गहरा लगाव।'),
 'm09': dict(de='Angenehme Empfindung, die die Sinne bereiten.', es='Sensación agradable que procuran los sentidos.', it='Sensazione piacevole che danno i sensi.', pt='Sensação agradável que los sentidos proporcionan.'.replace('los','os'), ru='Приятное ощущение, которое дают органы чувств.', zh='五官带来的愉悦感受。', ar='إحساس ممتع تمنحه الحواس.', hi='इंद्रियों से मिलने वाला सुखद अनुभव।'),
}
NEWW = {'es': dict(w='placer', art='el', g='m'), 'pt': dict(w='prazer', art='o', g='m'), 'ru': dict(w='удовольствие', art=None, g='n'),
        'ar': dict(w='متعة', art=None, g='f'), 'hi': dict(w='आनंद', art=None, g='m')}
def val(lang, t): return {'t': t, 'verified': False} if lang in UNV else t
for mm in d['meanings']:
    i = mm['id']
    mm['examples'] = {l: val(l, t) for l, t in EX[i].items()}
    for l, t in GL[i].items(): mm['gloss'][l] = val(l, t)
    if i == 'm09':
        for l, w in NEWW.items():
            mm['words'][l] = [dict(w, verified=False, sim=0.9)]
    for l in list(mm['words']):
        pass
# 語順を言語表の順にそろえる
order = [x['c'] for x in d['langs']]
for mm in d['meanings']:
    mm['words'] = {c: mm['words'][c] for c in order if c in mm['words']}
    mm['gloss'] = {c: mm['gloss'][c] for c in order if c in mm['gloss']}
    mm['examples'] = {c: mm['examples'][c] for c in order if c in mm['examples']}
s = s[:m.start(2)] + json.dumps(d, ensure_ascii=False, indent=0) + s[m.end(2):]
open(P, 'w', encoding='utf-8').write(s)
