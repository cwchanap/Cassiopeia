import type { Catalog } from './types';

/** Names and descriptions authored in the game content: people, places, items, arts, battles. */
export const CONTENT: Catalog = {
	// People
	Initiate: { zh: '新弟子', ja: '新弟子' },
	You: { zh: '你', ja: 'あなた' },
	'Elder Shen': { zh: '沈長老', ja: '沈長老' },
	'Senior Brother Lu': { zh: '陸師兄', ja: '陸師兄' },
	Lu: { zh: '陸', ja: '陸' },
	'Auntie Qin': { zh: '秦大娘', ja: '秦おばさん' },
	'Old Zhu': { zh: '朱老伯', ja: '朱じいさん' },
	'Peddler Wei': { zh: '魏貨郎', ja: '行商の魏' },
	'Junior Sister Mei': { zh: '梅師妹', ja: '梅師妹' },
	Mei: { zh: '梅', ja: '梅' },
	'Brother Shi': { zh: '石師兄', ja: '石師兄' },
	Shi: { zh: '石', ja: '石' },
	'Sister Lan': { zh: '嵐師姐', ja: '嵐師姐' },
	Lan: { zh: '嵐', ja: '嵐' },
	'Brother Tao': { zh: '陶師兄', ja: '陶師兄' },
	Tao: { zh: '陶', ja: '陶' },

	// Opponents
	'Senior Disciple': { zh: '資深弟子', ja: '古参の弟子' },
	Senior: { zh: '資深', ja: '古参' },
	'Sparring Disciple': { zh: '陪練弟子', ja: '稽古相手の弟子' },
	'Palm 1': { zh: '掌一', ja: '掌・一' },
	'Palm 2': { zh: '掌二', ja: '掌・二' },
	'Palm 3': { zh: '掌三', ja: '掌・三' },
	'Dart Thrower': { zh: '飛鏢手', ja: '鏢使い' },
	Darts: { zh: '飛鏢', ja: '鏢' },
	'Sparring Partner': { zh: '搭檔', ja: '相方' },
	Partner: { zh: '搭檔', ja: '相方' },
	'Bandit Chief': { zh: '賊寇頭目', ja: '賊の頭' },
	Chief: { zh: '頭目', ja: '頭' },
	'Bandit Blade': { zh: '賊寇刀手', ja: '賊の刀使い' },
	'Blade 1': { zh: '刀手一', ja: '刀・一' },
	'Blade 2': { zh: '刀手二', ja: '刀・二' },
	'Blade 3': { zh: '刀手三', ja: '刀・三' },
	'Blade 4': { zh: '刀手四', ja: '刀・四' },
	'Bandit Archer': { zh: '賊寇射手', ja: '賊の射手' },
	'Archer 1': { zh: '射手一', ja: '射手・一' },
	'Archer 2': { zh: '射手二', ja: '射手・二' },

	// Places and objects
	'Whispering Bamboo Shrine': { zh: '竹語祠', ja: '竹語祠' },
	'Cloudrest Monastery': { zh: '雲棲寺', ja: '雲棲寺' },
	'Jadebank Market': { zh: '玉岸集', ja: '玉岸市場' },
	'Shrine Bell': { zh: '祠鐘', ja: '祠の鐘' },
	'Practice Dart': { zh: '練習鏢', ja: '稽古用の鏢' },

	// Battles
	'First-Day Spar': { zh: '首日切磋', ja: '初日の手合わせ' },
	'Squad Practice': { zh: '小隊演練', ja: '隊の稽古' },
	'Shi Spar': { zh: '石師兄切磋', ja: '石師兄との手合わせ' },
	'Tao Pair Spar': { zh: '雙人切磋', ja: '二人組の手合わせ' },
	'Win the spar': { zh: '贏得切磋', ja: '手合わせに勝つ' },
	'Win the squad practice': { zh: '贏得小隊演練', ja: '隊の稽古に勝つ' },
	'Win the pair spar': { zh: '贏得雙人切磋', ja: '二人組の手合わせに勝つ' },
	'Drive the bandits from the shrine grove': {
		zh: '把賊寇趕出祠堂竹林',
		ja: '竹林から賊を追い払う'
	},
	Retry: { zh: '重試', ja: 'やり直す' },
	'Spar again': { zh: '再切磋一次', ja: 'もう一度手合わせ' },
	'Practice again': { zh: '再演練一次', ja: 'もう一度稽古' },
	'Fight again': { zh: '再戰一次', ja: 'もう一度戦う' },

	// Weapons
	Sword: { zh: '劍', ja: '剣' },
	Sabre: { zh: '刀', ja: '刀' },
	'Hidden weapons': { zh: '暗器', ja: '暗器' },
	Staff: { zh: '棍', ja: '棍' },
	Palm: { zh: '掌', ja: '掌' },
	Spear: { zh: '槍', ja: '槍' },

	// Arts
	'Sect Sword Form': { zh: '本門劍式', ja: '本門剣式' },
	'Balanced jian forms: measured cuts, precise thrusts and a sweeping finish.': {
		zh: '攻守均衡的劍式：沉穩的斬擊、精準的刺擊，再以橫掃收尾。',
		ja: '均整のとれた剣の型。落ち着いた斬り、正確な突き、薙ぎ払いの締め。'
	},
	'Pine Wind Sword': { zh: '松風快劍', ja: '松風快剣' },
	'Quick, straight cuts that spend little qi and never sweep.': {
		zh: '快而直的劍招，耗真氣少，沒有橫掃。',
		ja: '速く真っすぐな剣。真気の消費は少なく、薙ぎ払いはない。'
	},
	'Flowing Water Sabre': { zh: '流水刀', ja: '流水刀' },
	'Flowing cuts that sweep the front and end in one heavy blow along a line.': {
		zh: '刀勢如流水，先橫掃身前，再沿直線劈出重重一刀。',
		ja: '流れる刀で前方を薙ぎ、最後は一直線に重い一撃を放つ。'
	},
	'Breaking Sabre': { zh: '破陣刀', ja: '破陣刀' },
	'Heavy cuts that go straight through Guard.': {
		zh: '沉重的刀招，直接破開防禦。',
		ja: '防御をそのまま断ち割る重い刀。'
	},
	'Willow Darts': { zh: '柳葉鏢', ja: '柳葉鏢' },
	'Thrown darts that strike from range and finish with a falling volley.': {
		zh: '從遠處擲鏢傷敵，最後以一陣落鏢收尾。',
		ja: '遠くから鏢を打ち、最後は降り注ぐ連投で締める。'
	},
	'Flying Locust Stones': { zh: '飛蝗石', ja: '飛蝗石' },
	'Thrown stones with a shorter reach than darts, for very little qi.': {
		zh: '擲出飛石，射程比飛鏢短，但只耗很少真氣。',
		ja: '石を投げる。鏢より届く距離は短いが、真気の消費はごくわずか。'
	},
	'Monk Staff': { zh: '僧棍', ja: '僧棍' },
	'Long staff sweeps that control a wide arc and end in a whirling blow.': {
		zh: '長棍橫掃，控制寬闊的弧形，最後以旋風一擊收尾。',
		ja: '長い棍で広い弧を制し、最後は旋風の一撃を放つ。'
	},
	'Drifting Wind Staff': { zh: '隨風棍', ja: '随風棍' },
	'Straight thrusts that save qi for one wide sweep at the end.': {
		zh: '直線出棍，省下真氣，最後才橫掃一片。',
		ja: '真っすぐ突いて真気を温存し、最後に大きく薙ぎ払う。'
	},
	'Stone Palm': { zh: '石掌', ja: '石掌' },
	'Iron palm strikes that trade reach for crushing force and break through Guard.': {
		zh: '如鐵的掌法，捨距離換取剛猛，能擊破防禦。',
		ja: '間合いを捨てて剛力を取る鉄の掌。防御をも打ち破る。'
	},
	'Cotton Palm': { zh: '綿掌', ja: '綿掌' },
	'Soft palms that drain the qi of every foe they hit.': {
		zh: '柔掌，化去所中之敵的真氣。',
		ja: '当てた敵すべての真気を奪う、柔らかな掌。'
	},
	'Vanguard Spear': { zh: '破軍槍', ja: '破軍槍' },
	'Long thrusts that run through a whole line of foes.': {
		zh: '長槍直刺，貫穿整排敵人。',
		ja: '並んだ敵をまとめて貫く長い突き。'
	},
	'Wandering Dragon Spear': { zh: '遊龍槍', ja: '遊龍槍' },
	'A long thrust and a wide tail sweep, for less qi than the Vanguard Spear.': {
		zh: '一記長刺，一記寬闊的擺尾，比破軍槍省真氣。',
		ja: '長い突きと大きな尾払い。破軍槍より真気の消費が少ない。'
	},
	'Sect Breathing Method': { zh: '本門吐納法', ja: '本門呼吸法' },
	'Foundational breathing that deepens the qi pool and gathers steadily.': {
		zh: '打根基的吐納法，真氣充盈，聚氣穩定。',
		ja: '基礎となる呼吸法。真気を深め、安定して気を練る。'
	},
	'Iron Body': { zh: '鐵布衫', ja: '鉄布衫' },
	'Hardened breath that softens blows, trading qi capacity for resilience.': {
		zh: '以硬氣卸去攻擊，犧牲真氣上限換取堅韌。',
		ja: '硬気で打撃を和らげる。真気の上限と引き換えに打たれ強くなる。'
	},
	'Flowing Cloud Steps': { zh: '流雲步', ja: '流雲歩' },
	'Lightfoot breathing that quickens the feet and adds one step of movement.': {
		zh: '輕身吐納，腳步更快，移動多走一格。',
		ja: '身を軽くする呼吸法。足が速まり、移動が一歩伸びる。'
	},
	'Still Lake Method': { zh: '靜湖心法', ja: '静湖心法' },
	'Lake-still breathing that deepens the qi pool and gathers quickly.': {
		zh: '心如靜湖的吐納法，真氣充盈，聚氣迅速。',
		ja: '湖のように静かな呼吸法。真気を深め、素早く気を練る。'
	},

	// Moves
	'Sword Cut': { zh: '斬劍', ja: '斬り' },
	'Piercing Thrust': { zh: '穿刺', ja: '貫き突き' },
	'Cloud Sweep': { zh: '掃雲', ja: '雲払い' },
	'Needles on Snow': { zh: '松針點雪', ja: '松針点雪' },
	'Wind Through Pines': { zh: '風過松林', ja: '松林の風' },
	'Roar of the Pines': { zh: '萬壑松濤', ja: '万壑松濤' },
	'Drawn Blade': { zh: '抽刀', ja: '抜刀' },
	'Cut the Stream': { zh: '斷水', ja: '断水' },
	'Cross the River': { zh: '橫江', ja: '横江' },
	'Split the Hill': { zh: '劈山', ja: '劈山' },
	'Cleave Armour': { zh: '斷甲', ja: '断甲' },
	'Sweep the Field': { zh: '橫掃千軍', ja: '横掃千軍' },
	'Dart Toss': { zh: '擲鏢', ja: '鏢打ち' },
	'Twin Darts': { zh: '雙鏢', ja: '双鏢' },
	'Falling Willow': { zh: '落柳', ja: '落柳' },
	'Testing Stone': { zh: '問路', ja: '探り石' },
	'Flying Locust': { zh: '飛蝗', ja: '飛蝗' },
	'String of Stones': { zh: '連珠', ja: '連珠' },
	'Staff Sweep': { zh: '掃棍', ja: '棍払い' },
	'Crossing Staff': { zh: '攔棍', ja: '交差棍' },
	'Whirling Staff': { zh: '旋風棍', ja: '旋風棍' },
	'Part the Grass': { zh: '撥草', ja: '草払い' },
	'Face the Wind': { zh: '迎風', ja: '迎風' },
	'Returning Wind': { zh: '迴風', ja: '回風' },
	'Palm Strike': { zh: '劈掌', ja: '掌打' },
	'Iron Palm': { zh: '鐵掌', ja: '鉄掌' },
	'Stone Breaker': { zh: '碎石', ja: '石砕き' },
	'Brushing Willow': { zh: '拂柳', ja: '払柳' },
	'Silk Winding': { zh: '纏絲', ja: '纏絲' },
	'Melting Snow': { zh: '化雪', ja: '化雪' },
	'Lift the Curtain': { zh: '挑簾', ja: '簾上げ' },
	'Long Drive': { zh: '長驅', ja: '長駆' },
	'Break the Ranks': { zh: '破軍', ja: '破軍' },
	'Probe the Sea': { zh: '探海', ja: '探海' },
	'Pierce the Clouds': { zh: '穿雲', ja: '穿雲' },
	'Tail Sweep': { zh: '擺尾', ja: '尾払い' },

	// Items
	'Lesser Healing Pill': { zh: '小療傷丹', ja: '小回復丹' },
	'Heal Pill': { zh: '療傷丹', ja: '回復丹' },
	'Restores 35 health.': { zh: '恢復 35 點氣血。', ja: '体力を 35 回復する。' },
	'Lesser Qi Pill': { zh: '小聚氣丹', ja: '小真気丹' },
	'Qi Pill': { zh: '聚氣丹', ja: '真気丹' },
	'Restores 35 qi.': { zh: '恢復 35 點真氣。', ja: '真気を 35 回復する。' },
	'Training Sword': { zh: '練習劍', ja: '稽古剣' },
	'A basic practice blade. Power +2.': {
		zh: '基本的練習用劍。威力 +2。',
		ja: '基本の稽古用の剣。威力 +2。'
	},
	'Linen Training Robe': { zh: '麻布練功服', ja: '麻の稽古着' },
	Robe: { zh: '衣袍', ja: '衣' },
	'Simple training robes. Max health +10.': {
		zh: '樸素的練功服。氣血上限 +10。',
		ja: '簡素な稽古着。体力上限 +10。'
	},
	'Tempered Practice Sword': { zh: '精鍊練習劍', ja: '鍛えた稽古剣' },
	'Temp. Sword': { zh: '精鍊劍', ja: '鍛え剣' },
	'A better balanced practice blade. Power +4.': {
		zh: '更趁手的練習用劍。威力 +4。',
		ja: '釣り合いの良い稽古用の剣。威力 +4。'
	},
	'Reinforced Training Robe': { zh: '加厚練功服', ja: '補強した稽古着' },
	'Rein. Robe': { zh: '加厚服', ja: '補強着' },
	'Layered robes for harder sparring. Max health +20.': {
		zh: '為激烈切磋縫製的多層練功服。氣血上限 +20。',
		ja: '激しい手合わせ向けの重ね着。体力上限 +20。'
	},
	'Jade Breathing Charm': { zh: '玉息護符', ja: '玉息の護符' },
	'Jade Charm': { zh: '玉護符', ja: '玉の護符' },
	'A small charm used for breath control. Max qi +20. Its battle qi effect is not yet active.': {
		zh: '用來調息的小護符。真氣上限 +20。戰鬥中的真氣效果尚未生效。',
		ja: '呼吸を整える小さな護符。真気上限 +20。戦闘中の真気への効果はまだ働かない。'
	},
	'Manual: Stone Palm': { zh: '秘笈：石掌', ja: '秘伝書：石掌' },
	'Teaches the Stone Palm external art.': {
		zh: '可學會外功「石掌」。',
		ja: '外功「石掌」を学べる。'
	},
	'Jade Coin': { zh: '玉幣', ja: '玉銭' },
	Coin: { zh: '玉幣', ja: '玉銭' },
	'Jade currency traded with the village.': {
		zh: '村裡通行的玉製錢幣。',
		ja: '村で使われる玉の銭。'
	},
	'Manual: Still Lake Method': { zh: '秘笈：靜湖心法', ja: '秘伝書：静湖心法' },
	'Still Lake': { zh: '靜湖', ja: '静湖' },
	'Teaches the Still Lake Method internal art.': {
		zh: '可學會內功「靜湖心法」。',
		ja: '内功「静湖心法」を学べる。'
	},

	// Art mastery
	Novice: { zh: '入門', ja: '入門' },
	Adept: { zh: '小成', ja: '小成' },
	Master: { zh: '大成', ja: '大成' },
	Perfected: { zh: '圓滿', ja: '円満' },
	入门: { zh: '入門', ja: '入門' },
	小成: { zh: '小成', ja: '小成' },
	大成: { zh: '大成', ja: '大成' },
	圆满: { zh: '圓滿', ja: '円満' },
	'Piercing Thrust reaches a third cell': {
		zh: '穿刺可及第三格',
		ja: '貫き突きが三マス目まで届く'
	},
	'Roar of the Pines costs 24 qi, not 32': {
		zh: '萬壑松濤耗 24 真氣，原為 32',
		ja: '万壑松濤の消費真気が 32 から 24 に'
	},
	'Cross the River reaches a third cell': { zh: '橫江可及第三格', ja: '横江が三マス目まで届く' },
	'Split the Hill also ignores Guard': { zh: '劈山也無視防禦', ja: '劈山も防御を無視する' },
	'Twin Darts reaches range 5, not 4': {
		zh: '雙鏢射程由 4 格增為 5 格',
		ja: '双鏢の射程が 4 から 5 に'
	},
	'Testing Stone reaches range 3, not 2': {
		zh: '問路射程由 2 格增為 3 格',
		ja: '探り石の射程が 2 から 3 に'
	},
	'Whirling Staff costs 30 qi, not 45': {
		zh: '旋風棍耗 30 真氣，原為 45',
		ja: '旋風棍の消費真気が 45 から 30 に'
	},
	'Returning Wind costs 25 qi, not 35': {
		zh: '迴風耗 25 真氣，原為 35',
		ja: '回風の消費真気が 35 から 25 に'
	},
	'Iron Palm also ignores Guard': { zh: '鐵掌也無視防禦', ja: '鉄掌も防御を無視する' },
	'Half of the qi it drains comes to the attacker': {
		zh: '所化真氣有一半歸自己',
		ja: '奪った真気の半分を得る'
	},
	'Lift the Curtain reaches a third cell': { zh: '挑簾可及第三格', ja: '簾上げが三マス目まで届く' },
	'Tail Sweep costs 28 qi, not 38': {
		zh: '擺尾耗 28 真氣，原為 38',
		ja: '尾払いの消費真気が 38 から 28 に'
	},
	'Take 70% of the damage, not 80%': {
		zh: '所受傷害由 80% 降為 70%',
		ja: '被ダメージが 80% から 70% に'
	},
	'Hits from behind count as hits from the side': {
		zh: '背擊只算側擊',
		ja: '背面攻撃を側面攻撃として受ける'
	},
	'Qi regen rises by 6 more': { zh: '真氣回復再 +6', ja: '真気回復がさらに +6' },
	'Sword Cut reaches a second cell': { zh: '斬劍可及第二格', ja: '斬りが二マス目まで届く' },
	'Roar of the Pines reaches a third cell': {
		zh: '萬壑松濤可及第三格',
		ja: '万壑松濤が三マス目まで届く'
	},
	'Cut the Stream costs 12 qi, not 22': {
		zh: '斷水耗 12 真氣，原為 22',
		ja: '断水の消費真気が 22 から 12 に'
	},
	'Sweep the Field costs 35 qi, not 50': {
		zh: '橫掃千軍耗 35 真氣，原為 50',
		ja: '横掃千軍の消費真気が 50 から 35 に'
	},
	'Falling Willow also ignores Guard': { zh: '落柳也無視防禦', ja: '落柳も防御を無視する' },
	'String of Stones reaches range 4, not 3': {
		zh: '連珠射程由 3 格增為 4 格',
		ja: '連珠の射程が 3 から 4 に'
	},
	'Whirling Staff also ignores Guard': { zh: '旋風棍也無視防禦', ja: '旋風棍も防御を無視する' },
	'Face the Wind reaches a third cell': { zh: '迎風可及第三格', ja: '迎風が三マス目まで届く' },
	'Stone Breaker costs 25 qi, not 35': {
		zh: '碎石耗 25 真氣，原為 35',
		ja: '石砕きの消費真気が 35 から 25 に'
	},
	'All of the qi it drains comes to the attacker': {
		zh: '所化真氣全數歸自己',
		ja: '奪った真気をすべて得る'
	},
	'Long Drive reaches a fourth cell': { zh: '長驅可及第四格', ja: '長駆が四マス目まで届く' },
	'Probe the Sea reaches a second cell': { zh: '探海可及第二格', ja: '探海が二マス目まで届く' },
	'Qi regen rises by 4 more': { zh: '真氣回復再 +4', ja: '真気回復がさらに +4' },
	'Take 65% of the damage, not 70%': {
		zh: '所受傷害由 70% 降為 65%',
		ja: '被ダメージが 70% から 65% に'
	},
	'Move one more cell': { zh: '移動再 +1 格', ja: '移動がさらに +1' },
	'Gather restores 15 more qi': { zh: '聚氣多回復 15 真氣', ja: '練気の回復 +15' },

	// Meridians and acupoints
	Conception: { zh: '任脈', ja: '任脈' },
	Governing: { zh: '督脈', ja: '督脈' },
	Pericardium: { zh: '手厥陰心包經', ja: '手厥陰心包経' },
	Kidney: { zh: '足少陰腎經', ja: '足少陰腎経' },
	任脉: { zh: '任脈', ja: '任脈' },
	督脉: { zh: '督脈', ja: '督脈' },
	手厥阴: { zh: '手厥陰', ja: '手厥陰' },
	足少阴: { zh: '足少陰', ja: '足少陰' },
	'Gather restores 10 more qi': { zh: '聚氣多回復 10 真氣', ja: '練気の回復 +10' },
	'Take 10% less damage': { zh: '所受傷害減少 10%', ja: '被ダメージ 10% 減' },
	'Counters hit at 75%, not 50%': {
		zh: '反擊威力由 50% 升為 75%',
		ja: '反撃の威力が 50% から 75% に'
	},
	'Agility +10 in all, so 1 more movement': {
		zh: '身法共 +10，移動多一格',
		ja: '敏捷が計 +10、移動が一歩伸びる'
	},
	'Origin Pass': { zh: '關元穴', ja: '関元穴' },
	'Sea of Qi': { zh: '氣海穴', ja: '気海穴' },
	'Chest Centre': { zh: '膻中穴', ja: '壇中穴' },
	'Gate of Life': { zh: '命門穴', ja: '命門穴' },
	'Great Vertebra': { zh: '大椎穴', ja: '大椎穴' },
	'Crown Meeting': { zh: '百會穴', ja: '百会穴' },
	'Marsh at the Bend': { zh: '曲澤穴', ja: '曲沢穴' },
	'Inner Pass': { zh: '內關穴', ja: '内関穴' },
	'Palace of Toil': { zh: '勞宮穴', ja: '労宮穴' },
	'Bubbling Spring': { zh: '湧泉穴', ja: '湧泉穴' },
	'Great Ravine': { zh: '太谿穴', ja: '太渓穴' },
	'Yin Valley': { zh: '陰谷穴', ja: '陰谷穴' },
	关元: { zh: '關元', ja: '関元' },
	气海: { zh: '氣海', ja: '気海' },
	膻中: { zh: '膻中', ja: '壇中' },
	命门: { zh: '命門', ja: '命門' },
	大椎: { zh: '大椎', ja: '大椎' },
	百会: { zh: '百會', ja: '百会' },
	曲泽: { zh: '曲澤', ja: '曲沢' },
	内关: { zh: '內關', ja: '内関' },
	劳宫: { zh: '勞宮', ja: '労宮' },
	涌泉: { zh: '湧泉', ja: '湧泉' },
	太溪: { zh: '太谿', ja: '太渓' },
	阴谷: { zh: '陰谷', ja: '陰谷' }
};
