import type { Catalog } from './types';

/**
 * What villagers say, plus quest titles and instructions. The Notion game wiki is the source of
 * truth for this file (遊戲劇情與世界觀, page 對話譯文): change the wiki first, then copy it here.
 */
export const DIALOGUE: Catalog = {
	// Elder Shen
	'So you are the new initiate. Bow, and let me look at you.': {
		zh: '你就是新來的弟子？行個禮，讓我好好看看你。',
		ja: 'お前が新しい弟子か。礼をして、顔をよく見せなさい。'
	},
	'Good. From today you train beneath this roof.': {
		zh: '好。從今日起，你就在本門屋簷下修行。',
		ja: 'よろしい。今日より、この屋根の下で修行に励め。'
	},
	'The gate markers on the north road come first — dash through all three in order.': {
		zh: '先去北路的標記那裡——依序衝過三處。',
		ja: 'まずは北の道の目印だ。三つを順に駆け抜けてみせよ。'
	},
	'The mountain rewards those who keep climbing.': {
		zh: '山，只回報不停攀登的人。',
		ja: '山は、登り続ける者にのみ報いる。'
	},
	'Bandits hold the shrine grove — the bell we rang this morning is theirs tonight.': {
		zh: '賊寇佔了祠堂的竹林。今早我們敲響的那口鐘，今夜落在他們手裡。',
		ja: '賊が祠の竹林を占拠した。今朝鳴らしたあの鐘は、今宵、奴らの手にある。'
	},
	'Choose four companions to march with you. Begin the march when the deployment is set.': {
		zh: '挑四位同門與你同行。布陣妥當，便出發。',
		ja: '共に行く仲間を四人選べ。布陣が整い次第、出立せよ。'
	},

	// Senior Brother Lu
	'Elder Shen sent you? Then you can stand in the ring.': {
		zh: '沈長老讓你來的？那你有資格下場。',
		ja: '沈長老の使いか？ なら、場に立つ資格はあるな。'
	},
	'Enough talk — show me what those legs can do!': {
		zh: '廢話少說——讓我看看你那雙腿的本事！',
		ja: '話は終わりだ。その足で何ができるか、見せてみろ！'
	},
	'So the initiate can hold a blade. Good.': {
		zh: '看來新弟子還握得住劍。很好。',
		ja: '新入りも剣は握れるようだな。上等だ。'
	},
	'The training yard is yours now — bring the others and we will drill as a squad.': {
		zh: '練武場現在是你的了——把其他人帶上，我們以小隊操練。',
		ja: '練武場は好きに使え。皆を連れてこい、隊を組んで稽古だ。'
	},
	'Earn your introduction first, initiate.': {
		zh: '新弟子，先去掙得引薦再來。',
		ja: '新入り、まずは紹介に値することを示してこい。'
	},

	// Auntie Qin
	"Elder Shen's new sprout, aren't you? He sends every first-day disciple to me.": {
		zh: '你就是沈長老新收的小苗子吧？頭一天的弟子，他都往我這兒送。',
		ja: '沈長老のところの新芽だね？ 初日の弟子は、みんなうちへ寄越すんだよ。'
	},
	'Two Lesser Healing Pills, fresh from the Herbalist. The sect keeps the tab.': {
		zh: '兩顆小療傷丹，藥鋪剛煉好的，帳記在門派頭上。',
		ja: '小回復丹を二つ、薬屋の出来立てだよ。お代は門派につけておくからね。'
	},
	'Put one where your hand falls — open your bag and set it on a quick slot.': {
		zh: '放一顆在順手的地方——打開行囊，把它擺進快捷欄。',
		ja: 'ひとつは手の届くところにね。荷物を開いて、早使い枠に入れておきな。'
	},
	'The Herbalist keeps a poultice for every training bruise, little one.': {
		zh: '孩子，練功練出來的瘀青，藥鋪都備著膏藥呢。',
		ja: '稽古の痣なら、どんなものにも効く膏薬が薬屋にあるからね、おちびさん。'
	},
	'Sister Lan? She prays at the bamboo shrine almost every morning.': {
		zh: '嵐師姐？她幾乎每天早上都在竹語祠祈福。',
		ja: '嵐かい？ ほとんど毎朝、竹の祠でお祈りしているよ。'
	},
	'Her joints ache in the river mist — she could use a friendly face.': {
		zh: '河霧一起，她的關節就疼——有張親切的臉陪陪她也好。',
		ja: '川霧が出ると節々が痛むのさ。親しい顔を見れば、きっと喜ぶよ。'
	},

	// Old Zhu
	'That bell has called disciples to dawn practice since before your elder was born.': {
		zh: '那口鐘喚弟子晨練的時候，你們長老都還沒出生呢。',
		ja: 'あの鐘はな、お前さんとこの長老が生まれる前から、弟子を朝稽古に呼んでおる。'
	},
	'Ring it true, little one, and even the bamboo seems to stand a little straighter.': {
		zh: '孩子，把它敲響、敲正，連竹子彷彿都會挺直一些。',
		ja: 'まっすぐ鳴らしてごらん。竹までもが、少し背筋を伸ばすように見えるぞ。'
	},

	// Peddler Wei
	'Charms, tonics, fresh river pears — Jadebank Market stocks whatever the mountain forgets.': {
		zh: '護符、補藥、新鮮河梨——山上忘了備的，玉岸集都有！',
		ja: '護符に滋養薬、採れたての川梨！ 山にない物は、玉岸市場に揃ってるよ。'
	},
	'Cross the last bridge before dusk, disciple. The boardwalk lamps are kind, but the river mist is not.':
		{
			zh: '這位弟子，天黑前過了最後那座橋吧。棧道的燈火有情，河上的霧可無情。',
			ja: '日暮れ前に最後の橋を渡りなよ、お弟子さん。桟道の灯は優しいが、川霧はそうはいかない。'
		},

	// Junior Sister Mei
	'Willow Darts keeps my hands busy, but the river keeps eating my practice darts.': {
		zh: '練柳葉鏢讓我手沒停過，可是河水老吞掉我的練習鏢。',
		ja: '柳葉鏢の稽古で手は休まらないんだけど、稽古用の鏢を川がどんどん飲んじゃうの。'
	},
	'If you find any lying on the west bank, bring them back before the reeds do.': {
		zh: '要是在西岸看到，趕在蘆葦藏起來之前幫我撿回來吧。',
		ja: '西岸に落ちていたら、葦に隠される前に持ってきてね。'
	},
	'You found me. My darts did not.': {
		zh: '你找到我了。我的鏢可沒有。',
		ja: 'あなたは私を見つけてくれた。私の鏢は、まだ迷子。'
	},
	'Three of them rolled into the west bank grass — I marked the spots.': {
		zh: '有三枚滾進西岸的草叢裡了——位置我都做了記號。',
		ja: '三本、西岸の草むらに転がっていったの。場所には印をつけておいたよ。'
	},
	'Bring them back and I will show you how a Willow throws.': {
		zh: '幫我撿回來，我就讓你見識柳葉是怎麼飛的。',
		ja: '拾ってきてくれたら、柳葉の投げ方を見せてあげる。'
	},
	'All three? You walk quickly for a first-day initiate.': {
		zh: '三枚都找到了？以頭一天的弟子來說，你腳程真快。',
		ja: '三本とも？ 初日の新弟子にしては、足が速いね。'
	},
	'Welcome to the squad — Willow Darts flies at your side now.': {
		zh: '那就一起走吧——往後柳葉鏢在你身旁飛。',
		ja: 'これで同じ隊の仲間だね。これからは柳葉鏢が、あなたの隣で飛ぶよ。'
	},

	// Brother Shi
	'The staff is not about strength. It is about where you stand when the strength arrives.': {
		zh: '使棍不靠蠻力，靠的是力到之時，你站在哪裡。',
		ja: '棍は力ではない。力が届くその時、どこに立っているかだ。'
	},
	'Come at me properly, initiate — the yard keeps the score, not the bruises.': {
		zh: '好好攻過來，新弟子——勝負由練武場來記，不看瘀青有幾塊。',
		ja: '本気で来い、新入り。勝敗を決めるのは練武場だ、痣の数ではない。'
	},
	'You are the one who out-stepped Lu? Then out-step me.': {
		zh: '身法勝過陸師兄的就是你？那就來勝過我。',
		ja: '陸の足を上回ったのはお前か。ならば、俺も上回ってみせろ。'
	},
	'The yard rules: one of me, one of you. Begin when you are ready.': {
		zh: '練武場的規矩：我一個，你一個。準備好就開始。',
		ja: '場の決まりは一対一。支度ができたら始めよう。'
	},

	// Sister Lan
	'The shrine keeps me breathing, but Auntie Qin keeps me standing.': {
		zh: '讓我心靜的是這座祠堂，讓我站得住的是秦大娘。',
		ja: '息を整えてくれるのはこの祠、立たせてくれるのは秦おばさんです。'
	},
	'Stand quietly here and even the bamboo joins the lesson.': {
		zh: '在這裡靜靜站著，連竹子也會一起修習。',
		ja: 'ここで静かに立っていると、竹までもが稽古に加わってくれます。'
	},
	'Auntie Qin sent you? She worries like the mountain leans — constantly.': {
		zh: '秦大娘讓你來的？她操起心來就像這山的斜坡，從來沒停過。',
		ja: '秦おばさんのお使いですか？ あの方の心配は山の傾きのよう。絶えることがありません。'
	},
	'Sit with me a while. A disciple who watches the bamboo breathe learns the sect faster.': {
		zh: '陪我坐一會兒吧。看得懂竹子呼吸的弟子，學本門功夫也快。',
		ja: '少し座っていきませんか。竹の呼吸を見つめる弟子は、門派の教えも早く身につきます。'
	},

	// Brother Tao
	'Two against two is the oldest lesson in the yard: trust your partner or lose twice.': {
		zh: '二對二是練武場最老的一課：信任搭檔，不然就輸兩次。',
		ja: '二対二は、この場で一番古い教えだ。相方を信じろ、さもなきゃ二度負ける。'
	},
	'Lu and I spar most evenings. You should watch before you try it.': {
		zh: '我和陸師兄傍晚常切磋。你先看看，再下場試。',
		ja: '夕方はたいてい陸と手合わせしてる。挑む前に、まず見ておくといい。'
	},
	'Lu speaks well of your footwork. Let us see it against two.': {
		zh: '陸師兄直誇你的步法。來看看你對上兩個人如何。',
		ja: '陸がお前の足さばきを褒めてたぞ。二人相手ならどうかな。'
	},
	'My partner and I start easy — mostly. Lu fights at your side.': {
		zh: '我和搭檔會先手下留情……大概吧。陸師兄跟你一隊。',
		ja: '俺と相方は軽く始めるさ……たぶんな。陸はお前の側で戦う。'
	},

	// The first day
	'First Day at the Sect': { zh: '入門首日', ja: '入門初日' },
	'拜师 Pay Respects': { zh: '拜師', ja: '入門の礼' },
	'Pay respects to Elder Shen in the courtyard': {
		zh: '到庭院向沈長老行禮',
		ja: '中庭の沈長老に挨拶する'
	},
	'轻功 Lightness Training': { zh: '輕功訓練', ja: '軽功の修行' },
	'Dash through the three gate markers in order': {
		zh: '依序衝過三處山門標記',
		ja: '門の目印三つを順に駆け抜ける'
	},
	'取药 Fetch Medicine': { zh: '取藥', ja: '薬の受け取り' },
	'Fetch medicine from Auntie Qin by the Herbalist and assign a pill to a quick slot': {
		zh: '向藥鋪旁的秦大娘取藥，並把一顆丹藥放進快捷欄',
		ja: '薬屋のそばの秦おばさんから薬を受け取り、丹薬を早使い枠に入れる'
	},
	'鸣钟 Ring the Shrine Bell': { zh: '鳴鐘', ja: '祠の鐘を鳴らす' },
	'Ring the shrine bell at the Whispering Bamboo Shrine west of the village': {
		zh: '到村子西邊的竹語祠敲響祠鐘',
		ja: '村の西、竹語祠の鐘を鳴らす'
	},
	'切磋 Spar': { zh: '切磋', ja: '手合わせ' },
	'Speak with Senior Brother Lu and win the spar': {
		zh: '與陸師兄交談，並贏得切磋',
		ja: '陸師兄に話しかけ、手合わせに勝つ'
	},
	'Village at peace — free roam': { zh: '村中太平——自由走動', ja: '村は平穏——自由に歩ける' },

	// Errands
	"Junior Sister Mei's Darts": { zh: '梅師妹的飛鏢', ja: '梅師妹の鏢' },
	'梅 Find the Darts': { zh: '尋找飛鏢', ja: '鏢を探して' },
	'Speak with Junior Sister Mei at the west end of the bridge': {
		zh: '到橋的西端與梅師妹交談',
		ja: '橋の西のたもとで梅師妹に話しかける'
	},
	'梅 Pick Up the Darts': { zh: '拾回飛鏢', ja: '鏢を拾う' },
	"Pick up the three practice darts on the river's west bank": {
		zh: '在河西岸拾回三枚練習鏢',
		ja: '川の西岸で稽古用の鏢を三本拾う'
	},
	'梅 Return to Mei': { zh: '回報梅師妹', ja: '梅のもとへ戻る' },
	'Return the darts to Junior Sister Mei': {
		zh: '把飛鏢還給梅師妹',
		ja: '梅師妹に鏢を返す'
	},
	"Brother Shi's Challenge": { zh: '石師兄的挑戰', ja: '石師兄の挑戦' },
	'石 Accept the Challenge': { zh: '接受挑戰', ja: '挑戦を受ける' },
	'Speak with Brother Shi in the courtyard and win his spar': {
		zh: '到庭院與石師兄交談，並贏得切磋',
		ja: '中庭の石師兄に話しかけ、手合わせに勝つ'
	},
	'Medicine for Sister Lan': { zh: '嵐師姐的藥', ja: '嵐師姐への薬' },
	'岚 Ask Auntie Qin': { zh: '詢問秦大娘', ja: '秦おばさんに尋ねる' },
	'Ask Auntie Qin about Sister Lan': {
		zh: '向秦大娘打聽嵐師姐',
		ja: '秦おばさんに嵐師姐のことを尋ねる'
	},
	'岚 Visit Sister Lan': { zh: '探望嵐師姐', ja: '嵐師姐を訪ねる' },
	'Visit Sister Lan at the Whispering Bamboo Shrine': {
		zh: '到竹語祠探望嵐師姐',
		ja: '竹語祠の嵐師姐を訪ねる'
	},
	'Two Against Two': { zh: '二對二', ja: '二対二' },
	'陶 Two Against Two': { zh: '二對二', ja: '二対二' },
	'Speak with Brother Tao and win the pair spar with Senior Brother Lu': {
		zh: '與陶師兄交談，並和陸師兄聯手贏得雙人切磋',
		ja: '陶師兄に話しかけ、陸師兄と組んで二人組の手合わせに勝つ'
	},
	'Bandits at the Gate': { zh: '賊寇臨門', ja: '門前の賊' },
	'敌 Drive Off the Bandits': { zh: '擊退賊寇', ja: '賊を追い払う' },
	'Speak with Elder Shen to drive the bandits from the shrine grove': {
		zh: '與沈長老交談，把賊寇趕出祠堂竹林',
		ja: '沈長老に話しかけ、祠の竹林から賊を追い払う'
	}
};
