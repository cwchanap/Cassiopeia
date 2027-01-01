import type { Catalog } from './types';

/** Screen labels, prompts and feedback from the HUD, the page and the simulation. */
export const UI: Catalog = {
	// Building blocks for lists and names
	', ': { zh: '、', ja: '、' },
	'{list} and {last}': { zh: '{list}和{last}', ja: '{list}と{last}' },
	'{name}:': { zh: '{name}：', ja: '{name}：' },
	'{speaker}: {line} (E)': { zh: '{speaker}：{line}（E）', ja: '{speaker}：{line}（E）' },
	'{item} x{count}': { zh: '{item} x{count}', ja: '{item} x{count}' },
	'{seconds}s': { zh: '{seconds} 秒', ja: '{seconds} 秒' },

	// Page, pause panel and fallbacks
	'Cassiopeia - Mountain Sect Initiate': {
		zh: 'Cassiopeia - 山門新弟子',
		ja: 'Cassiopeia - 山門の新弟子'
	},
	'Mountain sect courtyard': { zh: '山門庭院', ja: '山の門派の中庭' },
	Paused: { zh: '暫停', ja: '一時停止' },
	'A moment of stillness': { zh: '片刻寧靜', ja: 'ひとときの静けさ' },
	'Mute sound': { zh: '靜音', ja: '消音' },
	Volume: { zh: '音量', ja: '音量' },
	Language: { zh: '語言', ja: '言語' },
	'Press {key} to continue your journey.': {
		zh: '按 {key} 繼續旅程。',
		ja: '{key} キーで旅を続ける。'
	},
	Arrows: { zh: '方向鍵', ja: '矢印キー' },
	Move: { zh: '移動', ja: '移動' },
	Pause: { zh: '暫停', ja: '一時停止' },
	'Pause (Esc)': { zh: '暫停（Esc）', ja: '一時停止（Esc）' },
	Resume: { zh: '繼續', ja: '再開' },
	'Resume (Esc)': { zh: '繼續（Esc）', ja: '再開（Esc）' },
	'Deployment needs more room': { zh: '布陣需要更大的畫面', ja: '布陣には広い画面が必要です' },
	'The battle needs more room': { zh: '戰鬥需要更大的畫面', ja: '戦闘には広い画面が必要です' },
	'Resize the window to at least 960 × 640 to bring the board back.': {
		zh: '把視窗放大到至少 960 × 640，棋盤就會回來。',
		ja: 'ウィンドウを 960 × 640 以上に広げると盤面が戻ります。'
	},
	'3D scene unavailable': { zh: '無法顯示 3D 場景', ja: '3D シーンを表示できません' },
	'Unable to initialize the 3D scene.': {
		zh: '無法啟動 3D 場景。',
		ja: '3D シーンを起動できませんでした。'
	},

	// Village HUD
	'Player status': { zh: '玩家狀態', ja: 'プレイヤーの状態' },
	'Mountain sect': { zh: '山門', ja: '山の門派' },
	Health: { zh: '氣血', ja: '体力' },
	Qi: { zh: '真氣', ja: '真気' },
	Quest: { zh: '任務', ja: '任務' },
	Battle: { zh: '戰鬥', ja: '戦闘' },
	Dialogue: { zh: '對話', ja: '会話' },
	'Current objective': { zh: '目前目標', ja: '現在の目標' },
	'Step {step} of {count}': { zh: '第 {step}／{count} 步', ja: '{step}／{count}' },
	'Also open': { zh: '其他任務', ja: 'その他の任務' },
	'Village minimap': { zh: '村莊小地圖', ja: '村の地図' },
	'Village minimap, quest target {metres} metres away': {
		zh: '村莊小地圖，任務目標在 {metres} 公尺外',
		ja: '村の地図、任務の目標まで {metres} メートル'
	},
	'Dialogue with {name}': { zh: '與{name}對話', ja: '{name}との会話' },
	Continue: { zh: '繼續', ja: '次へ' },
	'The village is yours to explore.': { zh: '村子任你探索。', ja: '村を自由に歩いてみよう。' },
	'Press E to speak with {name}': { zh: '按 E 與{name}交談', ja: 'E：{name}と話す' },
	'Press E to ring the shrine bell': { zh: '按 E 敲響祠鐘', ja: 'E：祠の鐘を鳴らす' },
	'Press E to pick up the practice dart': { zh: '按 E 拾起練習鏢', ja: 'E：稽古用の鏢を拾う' },
	'Picked up a practice dart ({picked}/{total})': {
		zh: '拾起練習鏢（{picked}/{total}）',
		ja: '稽古用の鏢を拾った（{picked}/{total}）'
	},
	'Received {reward}': { zh: '獲得 {reward}', ja: '{reward} を受け取った' },
	'Won: {reward}': { zh: '贏得：{reward}', ja: '獲得：{reward}' },
	'Victory. Won: {reward}': { zh: '勝利。贏得：{reward}', ja: '勝利。獲得：{reward}' },
	'{name} joined the squad': { zh: '{name}加入小隊', ja: '{name}が仲間に加わった' },
	'Keyboard techniques': { zh: '鍵盤技能', ja: 'キー操作の技' },
	Qinggong: { zh: '輕功', ja: '軽功' },
	Ready: { zh: '就緒', ja: '使用可' },
	Arts: { zh: '武學', ja: '武術' },
	'Open arts (U)': { zh: '打開武學（U）', ja: '武術を開く（U）' },
	Open: { zh: '打開', ja: '開く' },
	'Quick slots': { zh: '快捷欄', ja: '早使い枠' },
	'Quick slot': { zh: '快捷欄', ja: '早使い枠' },
	Bag: { zh: '行囊', ja: '荷物' },
	'Open bag (I)': { zh: '打開行囊（I）', ja: '荷物を開く（I）' },
	Empty: { zh: '空', ja: '空き' },
	'{item}, slot {slot}': { zh: '{item}，第 {slot} 格', ja: '{item}、枠 {slot}' },
	'{item}, {count} remaining, slot {slot}': {
		zh: '{item}，剩 {count} 個，第 {slot} 格',
		ja: '{item}、残り {count}、枠 {slot}'
	},
	'{item} ×{count}, slot {slot}': {
		zh: '{item} ×{count}，第 {slot} 格',
		ja: '{item} ×{count}、枠 {slot}'
	},

	// Bag
	"The journey's essentials": { zh: '行走江湖必備', ja: '旅の必需品' },
	"Traveler's bag": { zh: '行囊', ja: '旅の荷物' },
	Close: { zh: '關閉', ja: '閉じる' },
	'Close bag': { zh: '關閉行囊', ja: '荷物を閉じる' },
	Consumables: { zh: '消耗品', ja: '消耗品' },
	'No consumables': { zh: '沒有消耗品', ja: '消耗品はない' },
	Equipment: { zh: '裝備', ja: '装備' },
	'No equipment': { zh: '沒有裝備', ja: '装備はない' },
	'No coin': { zh: '沒有玉幣', ja: '玉銭はない' },
	Manuals: { zh: '秘笈', ja: '秘伝書' },
	'No manuals': { zh: '沒有秘笈', ja: '秘伝書はない' },
	Weapon: { zh: '武器', ja: '武器' },
	Accessory: { zh: '飾品', ja: '装身具' },
	Equip: { zh: '裝備', ja: '装備する' },
	Equipped: { zh: '已裝備', ja: '装備中' },
	Read: { zh: '研讀', ja: '読む' },
	'Already known': { zh: '已學會', ja: '習得済み' },
	'Assign {item}': { zh: '放入{item}', ja: '{item}を入れる' },
	'Assign {item} to slot {slot}': {
		zh: '把{item}放進第 {slot} 格',
		ja: '{item}を枠 {slot} に入れる'
	},

	// Bag and arts feedback
	bag: { zh: '行囊', ja: '荷物' },
	'Bag open': { zh: '行囊開啟中', ja: '荷物を開いている' },
	'Bag opened': { zh: '已打開行囊', ja: '荷物を開いた' },
	'Bag closed': { zh: '已關閉行囊', ja: '荷物を閉じた' },
	'arts scroll': { zh: '武學卷軸', ja: '武術の巻物' },
	'Arts scroll open': { zh: '武學卷軸開啟中', ja: '武術の巻物を開いている' },
	'Arts scroll opened': { zh: '已打開武學卷軸', ja: '武術の巻物を開いた' },
	'Arts scroll closed': { zh: '已關閉武學卷軸', ja: '武術の巻物を閉じた' },
	'Cannot open the {name} while the {other} is open': {
		zh: '{other}開啟時不能打開{name}',
		ja: '{other}を開いている間は{name}を開けない'
	},
	'Cannot open the {name} right now': {
		zh: '現在不能打開{name}',
		ja: '今は{name}を開けない'
	},
	'Cannot equip items right now': { zh: '現在不能更換裝備', ja: '今は装備を変えられない' },
	'Cannot assign quick slots right now': {
		zh: '現在不能設定快捷欄',
		ja: '今は早使い枠を変えられない'
	},
	'Cannot read manuals right now': { zh: '現在不能研讀秘笈', ja: '今は秘伝書を読めない' },
	'Cannot equip arts right now': { zh: '現在不能更換武學', ja: '今は武術を変えられない' },
	'Cannot inspect arts right now': { zh: '現在不能查看武學', ja: '今は武術を調べられない' },
	'{item} is unavailable': { zh: '沒有{item}', ja: '{item}を持っていない' },
	'{item} cannot be equipped': { zh: '{item}不能裝備', ja: '{item}は装備できない' },
	'Equipped {item}': { zh: '已裝備{item}', ja: '{item}を装備した' },
	'Cleared slot {slot}': { zh: '已清空第 {slot} 格', ja: '枠 {slot} を空にした' },
	'{item} cannot be assigned': {
		zh: '{item}不能放進快捷欄',
		ja: '{item}は早使い枠に入れられない'
	},
	'Assigned {item} to slot {slot}': {
		zh: '已把{item}放進第 {slot} 格',
		ja: '{item}を枠 {slot} に入れた'
	},
	'Unknown manual': { zh: '未知的秘笈', ja: '不明な秘伝書' },
	'{item} is not a manual': { zh: '{item}不是秘笈', ja: '{item}は秘伝書ではない' },
	'{item} teaches an art the sect already knows': {
		zh: '{item}記載的武學，本門早已學會',
		ja: '{item}の武術は、もう門派に伝わっている'
	},
	'Learned {art}': { zh: '學會{art}', ja: '{art}を習得した' },
	'Unknown art': { zh: '未知的武學', ja: '不明な武術' },
	'{name} has not joined the sect': {
		zh: '{name}尚未加入門派',
		ja: '{name}はまだ門派に加わっていない'
	},
	'The sect has not learned {art}': {
		zh: '本門尚未學會{art}',
		ja: '門派はまだ{art}を習得していない'
	},
	'Only {name} can use {art}': { zh: '只有{name}能用{art}', ja: '{art}を使えるのは{name}だけ' },
	'{art} is already equipped': { zh: '{art}已經裝備', ja: '{art}はもう装備している' },
	'Inspected {art}': { zh: '已查看{art}', ja: '{art}を調べた' },

	// Arts scroll
	'Mastery levels': { zh: '武學十重', ja: '武術の十段階' },
	'Level {level}': { zh: '第 {level} 重', ja: '第 {level} 段階' },
	Reached: { zh: '已達', ja: '到達' },
	'Next, {cost}': { zh: '下一重，{cost}', ja: '次、{cost}' },
	'Later, {cost}': { zh: '其後，{cost}', ja: 'その後、{cost}' },
	'All three moves, as written in the manual': {
		zh: '三招照秘笈所載',
		ja: '三つの技、秘伝書のとおり'
	},
	'The breathing, as written in the manual': { zh: '吐納照秘笈所載', ja: '呼吸法、秘伝書のとおり' },
	'Damage +{percent}%': { zh: '傷害 +{percent}%', ja: 'ダメージ +{percent}%' },
	'Max qi +{maxQi}': { zh: '真氣上限 +{maxQi}', ja: '真気上限 +{maxQi}' },
	'Every move deals {percent}% more damage': {
		zh: '每招傷害增加 {percent}%',
		ja: 'すべての技のダメージ +{percent}%'
	},
	'Max qi +{maxQi}, qi regen +{qiRegen}': {
		zh: '真氣上限 +{maxQi}，真氣回復 +{qiRegen}',
		ja: '真気上限 +{maxQi}、真気回復 +{qiRegen}'
	},
	'Max qi +{maxQi} and qi regen +{qiRegen} in all': {
		zh: '真氣上限共 +{maxQi}，回復共 +{qiRegen}',
		ja: '真気上限が計 +{maxQi}、回復が計 +{qiRegen}'
	},
	'Raise to level {level} for {cost}': {
		zh: '以 {cost} 修為升至第 {level} 重',
		ja: '修為 {cost} で第 {level} 段階へ上げる'
	},
	'Level {level} needs {cost}, the sect has {amount}': {
		zh: '第 {level} 重需要 {cost}，門派現有 {amount}',
		ja: '第 {level} 段階には {cost} 必要、門派の修為は {amount}'
	},
	'Mastery belongs to the sect. Anyone who equips the art fights at its current level.': {
		zh: '武學造詣歸全門派所有，誰裝備這門武學，就以目前的重數出戰。',
		ja: '武術の段階は門派のもの。その武術を装備した者は誰でも今の段階で戦う。'
	},
	'The next milestone also reaches {offset} north of you.': {
		zh: '下一個境界還會打到你北方{offset}處。',
		ja: '次の節目では北に{offset}の所にも届く。'
	},
	'Cannot raise arts right now': { zh: '現在不能提升武學', ja: '今は武術の段階を上げられない' },
	'{art} is already at level {level}': {
		zh: '{art}已是第 {level} 重',
		ja: '{art}はすでに第 {level} 段階'
	},
	'Raise {art} to level {level} first': {
		zh: '請先將{art}升至第 {level} 重',
		ja: '先に{art}を第 {level} 段階へ上げてください'
	},
	'Level {level} needs {cost} cultivation': {
		zh: '第 {level} 重需要 {cost} 修為',
		ja: '第 {level} 段階には修為が {cost} 必要'
	},
	'The sect raised {art} to level {level}': {
		zh: '門派的{art}升至第 {level} 重',
		ja: '門派の{art}が第 {level} 段階に上がった'
	},
	'The sect raised {art} to level {level}, {milestone}': {
		zh: '門派的{art}升至第 {level} 重，已達{milestone}',
		ja: '門派の{art}が第 {level} 段階、{milestone}に達した'
	},
	'{amount} base damage +{percent}%, actual varies with combat modifiers': {
		zh: '基本傷害 {amount} +{percent}%，實際數值隨戰況增減',
		ja: '基本ダメージ {amount} +{percent}%（実際の値は戦況で変わる）'
	},
	'; drains {amount} qi from each target and gains {percent}% of it': {
		zh: '；化去每個目標 {amount} 真氣，並得其中 {percent}%',
		ja: '；各対象の真気を {amount} 奪い、その {percent}% を得る'
	},
	'Mastery +{percent}%': { zh: '造詣 +{percent}%', ja: '練度 +{percent}%' },
	'+{amount} qi back': { zh: '回收 +{amount} 真氣', ja: '真気 +{amount} 戻る' },
	'Sect scroll': { zh: '門派卷軸', ja: '門派の巻物' },
	'Martial arts': { zh: '武學', ja: '武術' },
	'Joined disciples': { zh: '已加入的弟子', ja: '加わった弟子' },
	'Weapon: {weapon}': { zh: '兵器：{weapon}', ja: '武器：{weapon}' },
	'Change external art': { zh: '更換外功', ja: '外功を変更' },
	'Change internal art': { zh: '更換內功', ja: '内功を変更' },
	'{art} moves': { zh: '{art}的招式', ja: '{art}の技' },
	'Equip {art}': { zh: '裝備{art}', ja: '{art}を装備する' },
	'Only {name} can use this art.': {
		zh: '只有{name}能用這門武學。',
		ja: 'この武術を使えるのは{name}だけです。'
	},
	Raise: { zh: '提升', ja: '上げる' },
	'Selected art': { zh: '所選武學', ja: '選んだ武術' },
	'Base damage': { zh: '基本傷害', ja: '基本ダメージ' },
	'Qi cost': { zh: '消耗真氣', ja: '消費真気' },
	'Qi drained': { zh: '化去真氣', ja: '奪う真気' },
	'Drained qi gained': { zh: '回收真氣', ja: '戻る真気' },
	'Sect library': { zh: '門派武學庫', ja: '門派の書庫' },
	'{weapon} arts': { zh: '{weapon}類武學', ja: '{weapon}の武術' },
	'Internal arts': { zh: '內功', ja: '内功' },
	'Other weapons': { zh: '其他兵器', ja: '他の武器' },
	'{weapon}, for {name}': { zh: '{weapon}（{name}）', ja: '{weapon}（{name}）' },
	'No disciples have joined the sect yet.': {
		zh: '還沒有弟子加入。',
		ja: 'まだ弟子が加わっていません。'
	},
	'Practised by {names}': { zh: '修習者：{names}', ja: '修行中：{names}' },
	'No one currently practises it': { zh: '目前無人修習', ja: '今は誰も修行していない' },
	Select: { zh: '選擇', ja: '選ぶ' },
	New: { zh: '新', ja: '新' },
	Basic: { zh: '普通', ja: '基本' },
	Technique: { zh: '招式', ja: '技' },
	Finisher: { zh: '絕招', ja: '奥義' },
	'Core stats': { zh: '基本能力', ja: '基本能力' },
	Power: { zh: '威力', ja: '威力' },
	Agility: { zh: '身法', ja: '敏捷' },
	Movement: { zh: '移動', ja: '移動' },
	'Passive effects': { zh: '被動效果', ja: '常時効果' },
	'Qi regen': { zh: '真氣回復', ja: '真気回復' },
	Gather: { zh: '聚氣', ja: '練気' },
	'Damage taken': { zh: '所受傷害', ja: '被ダメージ' },
	'Move bonus': { zh: '移動加成', ja: '移動補正' },

	// Cultivation and meridians
	Meridians: { zh: '經脈', ja: '経脈' },
	Cultivation: { zh: '修為', ja: '修為' },
	修: { zh: '修', ja: '修' },
	'shared by the sect': { zh: '全門派共用', ja: '門派で共有' },
	'Cultivation +{amount}': { zh: '修為 +{amount}', ja: '修為 +{amount}' },
	'{name} joined the squad · +{amount} cultivation': {
		zh: '{name}加入小隊 · 修為 +{amount}',
		ja: '{name}が仲間に加わった · 修為 +{amount}'
	},
	'{name}, {open} of {total} points open': {
		zh: '{name}，已打通 {open}/{total} 個穴道',
		ja: '{name}、開いた経穴 {open}/{total}'
	},
	'{open} of {total} points open': {
		zh: '已打通 {open}/{total} 個穴道',
		ja: '開いた経穴 {open}/{total}'
	},
	'Front view': { zh: '正面', ja: '正面' },
	'Back view': { zh: '背面', ja: '背面' },
	'Selected point': { zh: '所選穴道', ja: '選んだ経穴' },
	'{meridian} meridian, point {point} of {count}': {
		zh: '{meridian}，第 {point} 穴，共 {count} 穴',
		ja: '{meridian}、{count} 穴のうち {point} 番目'
	},
	'Whole meridian: {effect}': { zh: '全脈貫通：{effect}', ja: '全脈開通：{effect}' },
	'Open, {effect}': { zh: '已通 {effect}', ja: '開通 {effect}' },
	'+{amount} max qi': { zh: '真氣 +{amount}', ja: '真気 +{amount}' },
	'+{amount} health': { zh: '氣血 +{amount}', ja: '体力 +{amount}' },
	'+{amount} power': { zh: '威力 +{amount}', ja: '威力 +{amount}' },
	'+{amount} agility': { zh: '身法 +{amount}', ja: '敏捷 +{amount}' },
	'Open point for {cost}': { zh: '衝穴，花費 {cost} 修為', ja: '修為 {cost} で開く' },
	'Needs {cost} cultivation': { zh: '需要 {cost} 修為', ja: '修為が {cost} 必要' },
	'Already open': { zh: '已經打通', ja: '開通済み' },
	'Open {point} first': { zh: '請先打通{point}', ja: '先に{point}を開く' },
	'Full meridian effects': { zh: '全脈貫通效果', ja: '全脈開通の効果' },
	"Reset this disciple's points": {
		zh: '散功，重置這名弟子的穴道',
		ja: '散功：この弟子の経穴を閉じる'
	},
	'Free. All the cultivation comes back.': {
		zh: '免費，修為全數歸還。',
		ja: '無料。修為はすべて戻ります。'
	},
	'{name} opened {point}': { zh: '{name}打通了{point}', ja: '{name}が{point}を開いた' },
	'{point} is already open': { zh: '{point}已經打通', ja: '{point}はもう開いている' },
	'{point} needs {cost} cultivation': {
		zh: '打通{point}需要 {cost} 修為',
		ja: '{point}を開くには修為が {cost} 必要'
	},
	'{name} has no open points': { zh: '{name}還沒有打通的穴道', ja: '{name}には開いた経穴がない' },
	'{name} got {amount} cultivation back': {
		zh: '{name}散功，取回 {amount} 修為',
		ja: '{name}が散功し、修為 {amount} が戻った'
	},
	'Unknown point': { zh: '沒有這個穴道', ja: 'その経穴はない' },
	'Cannot open points right now': { zh: '現在無法衝穴', ja: '今は経穴を開けない' },
	'Cannot reset points right now': { zh: '現在無法散功', ja: '今は散功できない' },

	// Move descriptions
	'{targeting}; {damage}; {cost}; {guard}{drain}': {
		zh: '{targeting}；{damage}；{cost}；{guard}{drain}',
		ja: '{targeting}；{damage}；{cost}；{guard}{drain}'
	},
	'Single target, range {range}': { zh: '單一目標，射程 {range}', ja: '単体、射程 {range}' },
	'Line of {length}': { zh: '直線 {length} 格', ja: '直線 {length} マス' },
	'Arc around the aim': { zh: '以目標為中心的弧形', ja: '狙いを中心とした弧' },
	'{amount} base damage, actual varies with combat modifiers': {
		zh: '基本傷害 {amount}，實際數值隨戰況增減',
		ja: '基本ダメージ {amount}（実際の値は戦況で変わる）'
	},
	'no qi': { zh: '不耗真氣', ja: '真気の消費なし' },
	'{amount} qi': { zh: '{amount} 真氣', ja: '真気 {amount}' },
	'ignores Guard': { zh: '無視防禦', ja: '防御を無視' },
	'Guard applies': { zh: '受防禦影響', ja: '防御で軽減される' },
	'; drains {amount} qi from each target': {
		zh: '；化去每個目標 {amount} 真氣',
		ja: '；各対象の真気を {amount} 奪う'
	},
	'1 cell': { zh: '1 格', ja: '1 マス' },
	'one cell': { zh: '1 格', ja: '1 マス' },
	'{count} cells': { zh: '{count} 格', ja: '{count} マス' },
	'directly ahead': { zh: '正前方', ja: '正面' },
	'{cells} to the left': { zh: '左側 {cells}', ja: '左に {cells}' },
	'{cells} to the right': { zh: '右側 {cells}', ja: '右に {cells}' },
	'The {count} struck cells sit {offset} north of you.': {
		zh: '擊中的 {count} 格在你北方 {offset}處。',
		ja: '当たる {count} マスは北へ {offset}の位置。'
	},
	'The {count} struck cells sit {offset} north of you: {sides}.': {
		zh: '擊中的 {count} 格在你北方 {offset}處：{sides}。',
		ja: '当たる {count} マスは北へ {offset}の位置：{sides}。'
	},
	'The chosen target is {offset} north of you.': {
		zh: '所選目標在你北方 {offset}處。',
		ja: '選んだ対象は北へ {offset}の位置。'
	},
	'The struck cell lies {offset} north of you, straight ahead.': {
		zh: '擊中的格子在你正前方，往北 {offset}處。',
		ja: '当たるマスは正面、北へ {offset}の位置。'
	},
	'The {count} struck cells lie {offset} north of you, straight ahead.': {
		zh: '擊中的 {count} 格在你正前方，往北 {offset}處。',
		ja: '当たる {count} マスは正面、北へ {offset}の位置。'
	},
	'The muted cell {offset} north, between you and the target, is another legal aim.': {
		zh: '你與目標之間，往北 {offset}處的淡色格也可以瞄準。',
		ja: '対象との間、北へ {offset}の淡いマスも狙える。'
	},
	'The muted cells {offset} north, between you and the target, are other legal aims.': {
		zh: '你與目標之間，往北 {offset}處的淡色格也可以瞄準。',
		ja: '対象との間、北へ {offset}の淡いマスも狙える。'
	},
	'Range {range}; only the chosen cinnabar cell is struck, never the whole ray.': {
		zh: '射程 {range}；只擊中所選的硃紅格，不會擊中整條直線。',
		ja: '射程 {range}。当たるのは選んだ朱色のマスだけで、直線全体ではない。'
	},
	'Line of {length}; every cinnabar cell is struck.': {
		zh: '直線 {length} 格；每個硃紅格都會擊中。',
		ja: '直線 {length} マス。朱色のマスすべてに当たる。'
	},
	'Reach 1 arc; the cinnabar cell and both flanks are struck.': {
		zh: '距離 1 的弧形；擊中硃紅格和左右兩側。',
		ja: '距離 1 の弧。朱色のマスとその両脇に当たる。'
	},
	'North is up. Ink is you at the bottom centre; cinnabar is struck.': {
		zh: '上方為北。底部中央的墨色格是你，硃紅格是擊中範圍。',
		ja: '上が北。下中央の墨色が自分、朱色が当たる範囲。'
	},
	'Illustrative unobstructed board.': {
		zh: '示意圖，不含障礙。',
		ja: '障害物のない盤面での例。'
	},

	// Deployment
	'Squad deployment': { zh: '小隊布陣', ja: '隊の布陣' },
	'Deployment · Place up to {count} on jade cells': {
		zh: '最多派 {count} 人站上玉色格',
		ja: '翡翠色のマスに {count} 人まで配置'
	},
	Opponents: { zh: '對手', ja: '相手' },
	'Opponent starting health': { zh: '對手的起始氣血', ja: '相手の初期体力' },
	'{name} starting health {health} of {max}': {
		zh: '{name}起始氣血 {health}/{max}',
		ja: '{name}の初期体力 {health}/{max}'
	},
	Aggressor: { zh: '強攻型', ja: '強攻型' },
	Marksman: { zh: '遠攻型', ja: '遠撃型' },
	Guardian: { zh: '堅守型', ja: '守備型' },
	'Squad roster': { zh: '小隊名冊', ja: '隊の名簿' },
	Placing: { zh: '布置中', ja: '配置中' },
	'Always fights': { zh: '必定出戰', ja: '必ず出陣' },
	Placed: { zh: '已上場', ja: '配置済み' },
	Reserve: { zh: '待命', ja: '控え' },
	'Reserve {name}': { zh: '讓{name}待命', ja: '{name}を控えにする' },
	fighters: { zh: '人', ja: '人' },
	Grade: { zh: '關卡', ja: '関門' },
	'Grade {grade}': { zh: '第 {grade} 關', ja: '第{grade}関門' },
	'Grade {grade}, won': { zh: '第 {grade} 關，已通過', ja: '第{grade}関門、突破済み' },
	'Grade {grade}, open': { zh: '第 {grade} 關，可挑戰', ja: '第{grade}関門、挑戦可能' },
	'Grade {grade}, locked': { zh: '第 {grade} 關，未開啟', ja: '第{grade}関門、未開放' },
	'Practice grade': { zh: '演練關卡', ja: '稽古の関門' },
	'Easier grade': { zh: '上一關', ja: '前の関門' },
	'Harder grade': { zh: '下一關', ja: '次の関門' },
	'Opponent arts: {stage}': { zh: '對手武學：{stage}', ja: '相手の武術：{stage}' },
	'first win': { zh: '首勝', ja: '初勝利' },
	again: { zh: '再勝', ja: '再勝利' },
	'Win grade {grade} to open the next one': {
		zh: '先贏下第 {grade} 關，才能開啟下一關',
		ja: '第{grade}関門に勝つと次が開く'
	},
	'Begin battle': { zh: '開戰', ja: '戦闘開始' },
	Cancel: { zh: '取消', ja: '取り消す' },
	'Cancel placement': { zh: '取消布置', ja: '配置を取り消す' },
	Return: { zh: '返回', ja: '戻る' },
	'Return to the village': { zh: '返回村莊', ja: '村へ戻る' },
	'Select an ally · Enter begins the battle': {
		zh: '選擇同伴 · Enter 開戰',
		ja: '仲間を選ぶ · Enter で戦闘開始'
	},
	'{name}: pick a new jade cell · Enter places · Esc cancels': {
		zh: '{name}：選新的玉色格 · Enter 放置 · Esc 取消',
		ja: '{name}：新しい翡翠色のマスを選ぶ · Enter 配置 · Esc 取消'
	},
	'{name}: pick a jade cell · Enter deploys · Esc cancels': {
		zh: '{name}：選一個玉色格 · Enter 上場 · Esc 取消',
		ja: '{name}：翡翠色のマスを選ぶ · Enter 配置 · Esc 取消'
	},
	'Choose a cell on the board': { zh: '請選棋盤內的格子', ja: '盤面のマスを選んでください' },
	'Choose a jade starting cell': {
		zh: '請選玉色的起始格',
		ja: '翡翠色の開始マスを選んでください'
	},
	'That starting cell is blocked': { zh: '這個起始格有障礙', ja: 'その開始マスはふさがっている' },
	'That starting cell is taken': { zh: '這個起始格已有人', ja: 'その開始マスには仲間がいる' },
	'Unknown disciple': { zh: '未知的弟子', ja: '不明な弟子' },
	'That disciple has not joined your squad': {
		zh: '這位弟子尚未加入小隊',
		ja: 'その弟子はまだ隊に加わっていない'
	},
	'The hero always leads the squad': { zh: '小隊必定由你帶領', ja: '隊は必ずあなたが率いる' },
	'The squad is full ({limit}); reserve an ally first': {
		zh: '小隊已滿（{limit} 人），請先讓一位同伴待命',
		ja: '隊は満員（{limit} 人）。先に仲間を控えに回してください'
	},
	'Deployment reopened': { zh: '重新布陣', ja: '布陣をやり直す' },
	'Spar restarted': { zh: '重新開始切磋', ja: '手合わせをやり直す' },

	// Battle HUD
	'Battle controls': { zh: '戰鬥操作', ja: '戦闘操作' },
	'Turn order': { zh: '行動順序', ja: '行動順' },
	'Round {round}': { zh: '第 {round} 回合', ja: 'ラウンド {round}' },
	'This round': { zh: '本回合', ja: 'このラウンド' },
	'Next round': { zh: '下回合', ja: '次のラウンド' },
	Complete: { zh: '結束', ja: '終了' },
	'{count} foe remaining': { zh: '剩 {count} 名敵人', ja: '残る敵 {count} 人' },
	'{count} foes remaining': { zh: '剩 {count} 名敵人', ja: '残る敵 {count} 人' },
	'Turn steps': { zh: '行動步驟', ja: '手番の流れ' },
	Act: { zh: '行動', ja: '行動' },
	Face: { zh: '轉向', ja: '向き' },
	'{name} status': { zh: '{name}的狀態', ja: '{name}の状態' },
	'{name} health': { zh: '{name}的氣血', ja: '{name}の体力' },
	'Active disciple': { zh: '行動中的弟子', ja: '行動中の弟子' },
	Opponent: { zh: '對手', ja: '相手' },
	'Facing {facing}': { zh: '面向{facing}', ja: '{facing}向き' },
	N: { zh: '北', ja: '北' },
	E: { zh: '東', ja: '東' },
	S: { zh: '南', ja: '南' },
	W: { zh: '西', ja: '西' },
	Guarding: { zh: '防禦中', ja: '防御中' },
	Ground: { zh: '平地', ja: '平地' },
	Obstacle: { zh: '障礙', ja: '障害物' },
	Water: { zh: '水面', ja: '水面' },
	Bamboo: { zh: '竹林', ja: '竹林' },
	Start: { zh: '起點', ja: '開始点' },
	Blocked: { zh: '不可到達', ja: '移動不可' },
	'Rear strike': { zh: '背擊', ja: '背面攻撃' },
	'Side strike': { zh: '側擊', ja: '側面攻撃' },
	'Battle actions': { zh: '戰鬥行動', ja: '戦闘の行動' },
	'Art moves': { zh: '招式', ja: '技' },
	Item: { zh: '物品', ja: '道具' },
	'Range {range}': { zh: '射程 {range}', ja: '射程 {range}' },
	'Line {length}': { zh: '直線 {length}', ja: '直線 {length}' },
	Arc: { zh: '弧形', ja: '弧' },
	Guard: { zh: '防禦', ja: '防御' },
	Confirm: { zh: '確認', ja: '決定' },
	Back: { zh: '返回', ja: '戻る' },
	'End turn': { zh: '結束行動', ja: '手番終了' },
	'Move (M)': { zh: '移動（M）', ja: '移動（M）' },
	'Guard (G)': { zh: '防禦（G）', ja: '防御（G）' },
	'Gather (Q)': { zh: '聚氣（Q）', ja: '練気（Q）' },
	'Face (E)': { zh: '轉向（E）', ja: '向き（E）' },
	'End turn (Enter)': { zh: '結束行動（Enter）', ja: '手番終了（Enter）' },
	'Confirm (Enter)': { zh: '確認（Enter）', ja: '決定（Enter）' },
	'Back (Esc)': { zh: '返回（Esc）', ja: '戻る（Esc）' },
	'Retry (R)': { zh: '重試（R）', ja: 'やり直す（R）' },
	'{label} (R)': { zh: '{label}（R）', ja: '{label}（R）' },
	'Return (Enter)': { zh: '返回（Enter）', ja: '戻る（Enter）' },

	// Battle prompts
	'The battle is over.': { zh: '戰鬥結束。', ja: '戦闘は終わった。' },
	'Resolving the turn… Esc pauses': {
		zh: '行動進行中… Esc 暫停',
		ja: '行動を処理中… Esc 一時停止'
	},
	'Arrows face · Enter ends turn · Esc pauses': {
		zh: '方向鍵轉向 · Enter 結束行動 · Esc 暫停',
		ja: '矢印キーで向き · Enter 手番終了 · Esc 一時停止'
	},
	'Pick a target · Enter attack · Esc cancels': {
		zh: '選擇目標 · Enter 攻擊 · Esc 取消',
		ja: '対象を選ぶ · Enter 攻撃 · Esc 取消'
	},
	'Pick a reachable cell · Enter moves · Esc cancels': {
		zh: '選擇可到達的格子 · Enter 移動 · Esc 取消',
		ja: '移動先のマスを選ぶ · Enter 移動 · Esc 取消'
	},
	'Face (E) then Enter ends turn · Esc pauses': {
		zh: '轉向（E）後按 Enter 結束行動 · Esc 暫停',
		ja: '向き（E）を決めて Enter で手番終了 · Esc 一時停止'
	},
	'Move (M) · J/K/L act · Guard (G) · Gather (Q) · Esc': {
		zh: '移動（M） · J/K/L 出招 · 防禦（G） · 聚氣（Q） · Esc',
		ja: '移動（M） · J/K/L 技 · 防御（G） · 練気（Q） · Esc'
	},
	'J/K/L act · Guard (G) · Gather (Q) · Esc pauses': {
		zh: 'J/K/L 出招 · 防禦（G） · 聚氣（Q） · Esc 暫停',
		ja: 'J/K/L 技 · 防御（G） · 練気（Q） · Esc 一時停止'
	},
	'{error} · R retry · Enter return': {
		zh: '{error} · R 重試 · Enter 返回',
		ja: '{error} · R やり直す · Enter 戻る'
	},

	// Battle feedback
	'You have already acted this turn': { zh: '這次行動已經出過手', ja: 'この手番はもう行動した' },
	'You have already moved this turn': { zh: '這次行動已經移動過', ja: 'この手番はもう移動した' },
	'Select a reachable cell': { zh: '請選可到達的格子', ja: '移動できるマスを選んでください' },
	'Choose an action first': { zh: '請先選擇行動', ja: '先に行動を選んでください' },
	'Select a highlighted target': { zh: '請選標示出的目標', ja: '光っている対象を選んでください' },
	'Choose a move, Guard or Gather': {
		zh: '請選擇招式、防禦或聚氣',
		ja: '技、防御、練気のどれかを選んでください'
	},
	'Not enough qi': { zh: '真氣不足', ja: '真気が足りない' },
	'No target in range': { zh: '射程內沒有目標', ja: '射程内に対象がいない' },
	'Act first': { zh: '請先行動', ja: '先に行動してください' },
	'No {item} left': { zh: '{item}已用完', ja: '{item}はもうない' },
	'Health is full': { zh: '氣血已滿', ja: '体力はもう満ちている' },
	'Qi is full': { zh: '真氣已滿', ja: '真気はもう満ちている' },
	'Slot {slot} is empty': { zh: '第 {slot} 格是空的', ja: '枠 {slot} は空' },
	'{item} is not a battle pill': {
		zh: '{item}不是戰鬥用的丹藥',
		ja: '{item}は戦闘用の丹薬ではない'
	},

	// Forecast
	'Attack forecast': { zh: '攻擊預測', ja: '攻撃の予測' },
	Forecast: { zh: '預測', ja: '予測' },
	Hits: { zh: '擊中', ja: '命中' },
	Counters: { zh: '反擊', ja: '反撃' },
	'Counter · {name}': { zh: '反擊 · {name}', ja: '反撃 · {name}' },
	'−{amount} HP': { zh: '−{amount} 氣血', ja: '体力 −{amount}' },
	'−{amount} qi': { zh: '−{amount} 真氣', ja: '真気 −{amount}' },
	'{before} → {after} HP': { zh: '氣血 {before} → {after}', ja: '体力 {before} → {after}' },
	'Qi {before} → {after}': { zh: '真氣 {before} → {after}', ja: '真気 {before} → {after}' },
	'{amount} raw': { zh: '原始 {amount}', ja: '本来 {amount}' },
	Defeated: { zh: '擊倒', ja: '戦闘不能' },
	Front: { zh: '正面', ja: '正面' },
	'Side +25%': { zh: '側擊 +25%', ja: '側面 +25%' },
	'Rear +50%': { zh: '背擊 +50%', ja: '背面 +50%' },
	'Guard {percent}%': { zh: '防禦 {percent}%', ja: '防御 {percent}%' },
	'Cover {percent}%': { zh: '掩護 {percent}%', ja: '遮蔽 {percent}%' },
	'Passive {percent}%': { zh: '被動 {percent}%', ja: '常時 {percent}%' },
	'Attack {percent}%': { zh: '攻擊 {percent}%', ja: '攻撃 {percent}%' },
	'The counter ends the battle': { zh: '這次反擊會結束戰鬥', ja: 'この反撃で戦闘が終わる' },
	'This attack ends the battle': { zh: '這次攻擊會結束戰鬥', ja: 'この攻撃で戦闘が終わる' },
	'The fighter': { zh: '出手者', ja: '攻撃した者' },
	'{name} falls to the counter · the battle continues': {
		zh: '{name}會被反擊擊倒 · 戰鬥繼續',
		ja: '{name}は反撃で倒れる · 戦闘は続く'
	},
	'Enter confirm · Esc back': { zh: 'Enter 確認 · Esc 返回', ja: 'Enter 決定 · Esc 戻る' },

	// Result
	'Battle victory': { zh: '戰鬥勝利', ja: '戦闘に勝利' },
	'Battle defeat': { zh: '戰鬥落敗', ja: '戦闘に敗北' },
	Victory: { zh: '勝利', ja: '勝利' },
	Defeat: { zh: '落敗', ja: '敗北' },
	'{count} round': { zh: '{count} 回合', ja: '{count} ラウンド' },
	'{count} rounds': { zh: '{count} 回合', ja: '{count} ラウンド' },
	'New art': { zh: '新武學', ja: '新しい武術' },
	'Objective complete': { zh: '目標達成', ja: '目標達成' },

	// Hanzi that stand alone as a label, seal or badge. English keeps the Simplified glyph.
	气血: { zh: '氣血', ja: '体力' },
	内力: { zh: '真氣', ja: '真気' },
	初: { zh: '初', ja: '初' },
	北: { zh: '北', ja: '北' },
	布阵: { zh: '布陣', ja: '布陣' },
	切磋: { zh: '切磋', ja: '試合' },
	敌: { zh: '敵', ja: '敵' },
	胜: { zh: '勝', ja: '勝' },
	守: { zh: '守', ja: '守' },
	侧: { zh: '側', ja: '側' },
	背: { zh: '背', ja: '背' },
	陆: { zh: '陸', ja: '陸' },
	梅: { zh: '梅', ja: '梅' },
	石: { zh: '石', ja: '石' },
	岚: { zh: '嵐', ja: '嵐' },
	陶: { zh: '陶', ja: '陶' },
	剑: { zh: '劍', ja: '剣' },
	刀: { zh: '刀', ja: '刀' },
	暗: { zh: '暗', ja: '暗' },
	棍: { zh: '棍', ja: '棍' },
	掌: { zh: '掌', ja: '掌' },
	枪: { zh: '槍', ja: '槍' },
	玉: { zh: '玉', ja: '玉' },
	竹语祠: { zh: '竹語祠', ja: '竹語祠' },
	云栖寺: { zh: '雲棲寺', ja: '雲棲寺' },
	玉岸集: { zh: '玉岸集', ja: '玉岸市場' }
};
