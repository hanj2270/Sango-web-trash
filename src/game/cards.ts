import type { CardDef, TargetKind, EffectSpec, Arm } from './types';

export const BASE_POWER: Record<Arm, number> = { inf: 4, arc: 4, cav: 5 };
export const CARD_NAME: Record<Arm, string> = { inf: '步兵', arc: '弓兵', cav: '骑兵' };

const standard: CardDef[] = [
  {
    id: 'wu_jili', name: '激励', kind: 'wu', target: 'ownUnit',
    effects: [{ type: 'buff', flat: 2 }],
    desc: '选择1个友方存活单位，使其获得+2战力。',
    flavor: '一鼓作气，三军用命。'
  },
  {
    id: 'wu_jianzhen', name: '坚阵', kind: 'wu', target: 'ownInf',
    effects: [{ type: 'buff', flat: 2 }, { type: 'ward', value: 100 }],
    desc: '选择1个友方步兵单位，使其获得+2战力与100护盾。',
    flavor: '盾如山立，矢石不侵。'
  },
  {
    id: 'wu_chongfeng', name: '冲锋', kind: 'wu', target: 'ownCav',
    effects: [{ type: 'buff', flat: 3 }],
    desc: '选择1个友方骑兵单位，使其获得+3战力。',
    flavor: '铁骑突出，锐不可当。'
  },
  {
    id: 'wu_tuji', name: '突击', kind: 'wu', target: 'enemyUnit',
    effects: [{ type: 'damage', value: 160 }],
    desc: '对1个敌方存活单位造成160点伤害。',
    flavor: '以锐击疲，破其一点。'
  },
  {
    id: 'wu_qiangxingjun', name: '强行军', kind: 'wu', target: 'none',
    effects: [{ type: 'extraDeploy' }],
    desc: '需手中有可合法部署的兵力牌。结算后立即额外部署1张合法兵力牌；此奖励部署不另计战斗轮行动。',
    flavor: '卷甲疾趋，倍道兼行。'
  },
  {
    id: 'wu_xietong', name: '协同作战', kind: 'wu', target: 'ownUnit',
    effects: [{ type: 'rally' }],
    desc: '选择1个友方存活单位：同兵种每有1个其他己方存活单位，便获得+1战力（结算时决定）。',
    flavor: '同泽同袍，互为犄角。'
  },
  {
    id: 'zhi_guanxing', name: '观星', kind: 'zhi', target: 'none',
    effects: [{ type: 'draw', value: 1 }],
    desc: '抽1张牌。若手牌已满，抽到的牌直接进入弃牌堆。',
    flavor: '夜观天象，以察先机。'
  },
  {
    id: 'zhi_huogong', name: '火攻', kind: 'zhi', target: 'enemyArm', counterable: true,
    effects: [{ type: 'fireRow', value: 110 }],
    desc: '计谋·可识破。选择敌方有单位的1个兵种列，对该列每个敌方单位造成110×火势修正的伤害。',
    flavor: '因风纵火，焚其连营。'
  },
  {
    id: 'zhi_kongying', name: '空营计', kind: 'zhi', target: 'enemyArm', counterable: true,
    effects: [{ type: 'lockRow' }],
    desc: '计谋·可识破。指定敌方1个兵种列：直到其下一回合结束，不能在该列部署新单位（普通、额外、强制部署均受限）。',
    flavor: '偃旗息鼓，示敌以虚。'
  },
  {
    id: 'zhi_tianshi', name: '天时', kind: 'zhi', target: 'weather', counterable: true,
    effects: [{ type: 'setWeather' }],
    desc: '计谋·可识破。将本场天气改为指定的晴、雨、风或雾，立即按新天气重算双方战力。',
    flavor: '善用天时，胜于添兵。'
  },
  {
    id: 'zhi_youdi', name: '诱敌', kind: 'zhi', target: 'none', counterable: true,
    effects: [{ type: 'forceDeployRandom' }],
    desc: '计谋·可识破。需敌方手牌有兵力牌。结算时随机选其1张兵力牌尝试强制部署（归敌方所有）；目标列被封锁则失败并留在手牌。',
    flavor: '示弱以饵，使其自乱阵脚。'
  },
  {
    id: 'zhi_tiaohu', name: '调虎离山', kind: 'zhi', target: 'enemyHandArm', counterable: true,
    effects: [{ type: 'forceDeployArm' }],
    desc: '计谋·可识破。需敌方手牌有兵力牌。指定步兵、弓兵或骑兵一列，只随机强制尝试部署其手牌中该列的1张兵力牌；受空营封锁影响。',
    flavor: '引其离开巢穴，再图其城。'
  },
  {
    id: 'zhi_shipo', name: '识破', kind: 'zhi', target: 'none', responseOnly: true, isCounter: true,
    desc: '仅响应。取消栈顶刚打出的1张敌方可识破计谋。不消耗你的正常行动；无论是否被反间，本牌均进弃牌堆。',
    flavor: '虚则实之，实则虚之。'
  },
  {
    id: 'zhi_fanjian', name: '反间', kind: 'zhi', target: 'none', responseOnly: true, isCounter: true,
    desc: '仅响应。取消栈顶刚打出的1张敌方识破或反间。按逆序结算，可形成多层连环。',
    flavor: '以彼之谋，还施彼身。'
  }
];

function sig(
  officerId: string,
  name: string,
  target: TargetKind,
  effects: EffectSpec[],
  desc: string,
  flavor: string,
  counterable = false
): CardDef {
  return {
    id: `sig_${officerId}`,
    name,
    kind: 'signature',
    officerId,
    target,
    effects,
    counterable: counterable || undefined,
    desc,
    flavor
  };
}

const signatures: CardDef[] = [
  // ── 曹操阵营 ─────────────────────────────────────────────
  sig('cao_cao', '魏武雄略', 'none', [{ type: 'draw', value: 1 }, { type: 'globalBuff', side: 'own', flat: 1 }],
    '计谋·可识破。抽1张牌，并使己方所有已部署单位获得+1战力。', '周公吐哺，天下归心。', true),
  sig('xiahou_dun', '拔矢啖睛', 'ownUnit', [{ type: 'buff', flat: 3 }, { type: 'heal', value: 120 }],
    '选择1个友方存活单位：获得+3战力，并回复120名士兵（不超过编制）。', '父精母血，不可弃也。'),
  sig('xiahou_yuan', '神速奔袭', 'ownCav', [{ type: 'buff', flat: 3 }, { type: 'ward', value: 100 }],
    '选择1个友方骑兵单位：获得+3战力与100护盾。', '三日五百，六日一千。'),
  sig('cao_ren', '铁壁', 'ownInf', [{ type: 'buff', flat: 2 }, { type: 'ward', value: 180 }],
    '选择1个友方步兵单位：获得+2战力与180护盾。', '守如磐石，敌不能撼。'),
  sig('xun_yu', '王佐之才', 'none', [{ type: 'draw', value: 2 }],
    '抽2张牌，受手牌上限约束。', '运筹帷幄，镇守根本。'),
  sig('guo_jia', '遗计定辽', 'enemyUnit', [{ type: 'damage', value: 180 }],
    '计谋·可识破。对1个敌方存活单位造成180点伤害。', '兵贵神速，出敌不意。', true),
  sig('xu_chu', '虎痴', 'ownUnit', [{ type: 'buff', flat: 3 }, { type: 'heal', value: 80 }],
    '选择1个友方存活单位：获得+3战力并回复80名士兵。', '裸衣鏖战，勇冠三军。'),
  sig('dian_wei', '古之恶来', 'ownInf', [{ type: 'buff', flat: 1 }, { type: 'ward', value: 200 }],
    '选择1个友方步兵单位：获得+1战力与200护盾。', '双戟卫主，一步不退。'),

  // ── 刘备阵营 ─────────────────────────────────────────────
  sig('liu_bei', '仁德载世', 'none', [{ type: 'globalBuff', side: 'own', flat: 1, ward: 80 }],
    '己方所有已部署单位获得+1战力与80护盾。', '勿以恶小而为之，勿以善小而不为。'),
  sig('guan_yu', '武圣', 'ownUnit', [{ type: 'buff', flat: 4 }],
    '选择1个友方存活单位：获得+4战力。', '青龙偃月，威震华夏。'),
  sig('zhang_fei', '当阳桥喝', 'enemyArm', [{ type: 'rowDamage', value: 85 }, { type: 'rowDebuff', flat: -1 }],
    '战吼·可识破。选择敌方有单位的1列：对该列每个单位造成85点伤害，并使其获得-1战力。', '燕人张翼德在此，谁敢决死。', true),
  sig('zhao_yun', '七进七出', 'ownCav', [{ type: 'buff', flat: 2 }, { type: 'heal', value: 150 }, { type: 'ward', value: 100 }],
    '选择1个友方骑兵单位：获得+2战力，回复150名士兵并获得100护盾。', '血染征袍，龙胆护幼主。'),
  sig('xu_shu', '走马破阵', 'enemyArm', [{ type: 'rowDebuff', flat: -1, pct: -0.2 }],
    '计谋·可识破。选择敌方有单位的1列：该列每个敌方单位获得-1战力与-20%战力。', '临别荐贤，亦能破阵。', true),
  sig('jian_yong', '舌剑', 'enemyUnit', [{ type: 'buff', flat: -3 }],
    '选择1个敌方存活单位，使其获得-3战力。', '从容辩对，挫敌锐气。'),
  sig('mi_zhu', '倾产资军', 'none', [{ type: 'draw', value: 1 }, { type: 'globalBuff', side: 'own', flat: 1 }],
    '抽1张牌，己方所有已部署单位获得+1战力。', '散尽家财，同赴国难。'),
  sig('sun_qian', '游说', 'enemyUnit', [{ type: 'buff', flat: -2, pct: -0.1 }],
    '选择1个敌方存活单位：获得-2战力与-10%战力。', '片言动众，不战而屈人。'),

  // ── 孙策阵营 ─────────────────────────────────────────────
  sig('sun_ce', '小霸王', 'ownCav', [{ type: 'buff', flat: 4 }],
    '选择1个友方骑兵单位：获得+4战力。', '江东猛虎，锐气无双。'),
  sig('zhou_yu', '火烧赤壁', 'enemyArm', [{ type: 'fireRow', value: 150 }],
    '计谋·可识破。选择敌方有单位的1列：对该列每个敌方单位造成150×火势修正的伤害。', '万事俱备，只欠东风。', true),
  sig('cheng_pu', '三朝宿将', 'ownUnit', [{ type: 'buff', flat: 2 }, { type: 'ward', value: 150 }],
    '选择1个友方存活单位：获得+2战力与150护盾。', '历事三主，稳重自持。'),
  sig('huang_gai', '苦肉诱敌', 'ownArm', [{ type: 'rowBuff', flat: 2, ward: 80 }],
    '选择己方有单位的1列：该列所有己方单位获得+2战力与80护盾。', '愿受杖责，以取曹军之信。'),
  sig('han_dang', '先登', 'ownCav', [{ type: 'buff', flat: 3 }],
    '选择1个友方骑兵单位：获得+3战力。', '策马先登，斩将夺旗。'),
  sig('taishi_ci', '神射', 'enemyUnit', [{ type: 'damage', value: 200 }],
    '对1个敌方存活单位造成200点伤害。', '箭无虚发，敌将应弦而倒。'),
  sig('zhang_zhao', '文胆安邦', 'none', [{ type: 'globalBuff', side: 'own', ward: 120 }],
    '计谋·可识破。己方所有已部署单位获得120护盾。', '文武同心，江东乃安。', true),
  sig('lu_su', '斡旋', 'enemyUnit', [{ type: 'buff', flat: -1, pct: -0.25 }, { type: 'draw', value: 1 }],
    '选择1个敌方存活单位：获得-1战力与-25%战力，并抽1张牌。', '大智若愚，临事不苟。'),

  // ── 袁绍阵营 ─────────────────────────────────────────────
  sig('yuan_shao', '四世三公', 'ownArm', [{ type: 'rowBuff', flat: 2 }],
    '计谋·可识破。选择己方有单位的1列：该列所有己方单位获得+2战力。', '门生故吏，遍于天下。', true),
  sig('yan_liang', '河北上将', 'ownUnit', [{ type: 'buff', flat: 3 }],
    '选择1个友方存活单位：获得+3战力。', '勇冠三军，名震河朔。'),
  sig('wen_chou', '勇冠三军', 'ownCav', [{ type: 'buff', flat: 4 }],
    '选择1个友方骑兵单位：获得+4战力。', '延津跃马，锐不可当。'),
  sig('zhang_he', '临机巧变', 'ownUnit', [{ type: 'buff', flat: 2 }, { type: 'ward', value: 100 }],
    '选择1个友方存活单位：获得+2战力与100护盾。', '料战势地形，无不如计。'),
  sig('gao_lan', '陷阵', 'ownInf', [{ type: 'buff', flat: 3 }],
    '选择1个友方步兵单位：获得+3战力。', '步卒先登，撕裂敌阵。'),
  sig('tian_feng', '刚直谏策', 'enemyArm', [{ type: 'rowDebuff', flat: -2, pct: -0.15 }],
    '计谋·可识破。选择敌方有单位的1列：该列每个敌方单位获得-2战力与-15%战力。', '谋定而后动，直言而犯上。', true),
  sig('ju_shou', '监军固本', 'ownArm', [{ type: 'rowBuff', flat: 1, ward: 100 }],
    '选择己方有单位的1列：该列所有己方单位获得+1战力与100护盾。', '持重守成，不为奇险。'),
  sig('shen_pei', '死守孤城', 'ownArc', [{ type: 'rowBuff', flat: 2 }, { type: 'ward', value: 100 }],
    '选择己方弓兵列：该列所有己方弓兵单位获得+2战力与100护盾。', '矢尽粮绝，犹效死力。'),

  // ── 刘表阵营 ─────────────────────────────────────────────
  sig('liu_biao', '荆襄安民', 'none', [{ type: 'globalBuff', side: 'own', ward: 100 }, { type: 'draw', value: 1 }],
    '计谋·可识破。己方所有已部署单位获得100护盾，并抽1张牌。', '保境安民，坐观中原。', true),
  sig('huang_zhong', '百步穿杨', 'enemyUnit', [{ type: 'damage', value: 260 }],
    '对1个敌方存活单位造成260点伤害。', '百步之外，箭透重甲。'),
  sig('wei_yan', '奇兵突袭', 'enemyArm', [{ type: 'rowDamage', value: 90 }],
    '计谋·可识破。选择敌方有单位的1列：对该列每个敌方单位造成90点伤害。', '子午奇谋，险中求胜。', true),
  sig('wen_pin', '坚壁', 'ownUnit', [{ type: 'buff', flat: 2 }, { type: 'ward', value: 200 }],
    '选择1个友方存活单位：获得+2战力与200护盾。', '临危持重，壁垒森严。'),
  sig('kuai_liang', '雍季之谋', 'none', [{ type: 'draw', value: 2 }],
    '抽2张牌，受手牌上限约束。', '谋有缓急，利有远近。'),
  sig('kuai_yue', '度势', 'enemyUnit', [{ type: 'buff', flat: -2, pct: -0.15 }],
    '选择1个敌方存活单位：获得-2战力与-15%战力。', '审时度势，先计而后战。'),
  sig('huang_zu', '江夏悍勇', 'enemyUnit', [{ type: 'damage', value: 170 }],
    '对1个敌方存活单位造成170点伤害。', '恃江之险，弓弩齐发。'),
  sig('cai_mao', '水军都督', 'ownArc', [{ type: 'rowBuff', flat: 2 }],
    '选择己方弓兵列：该列所有己方弓兵单位获得+2战力。', '楼船蔽江，楫橹连云。'),

  // ── 董卓阵营 ─────────────────────────────────────────────
  sig('dong_zhuo', '暴虐无道', 'enemyArm', [{ type: 'rowDamage', value: 100 }],
    '选择敌方有单位的1列：对该列每个敌方单位造成100点伤害。', '西凉铁蹄，祸乱京师。'),
  sig('lv_bu', '飞将无双', 'ownCav', [{ type: 'buff', flat: 5 }],
    '选择1个友方骑兵单位：获得+5战力。', '人中吕布，马中赤兔。'),
  sig('li_ru', '鸩毒', 'enemyUnit', [{ type: 'buff', flat: -2, pct: -0.3 }],
    '选择1个敌方存活单位：获得-2战力与-30%战力。', '一杯毒酒，可乱一军。'),
  sig('jia_xu', '乱武', 'none', [{ type: 'globalBuff', side: 'enemy', flat: -1 }],
    '计谋·可识破。敌方所有已部署单位获得-1战力。', '算无遗策，明哲保身。', true),
  sig('hua_xiong', '斩将夺锐', 'enemyUnit', [{ type: 'damage', value: 190 }],
    '对1个敌方存活单位造成190点伤害。', '都督大破，追亡逐北。'),
  sig('li_jue', '凉州狼骑', 'ownCav', [{ type: 'buff', flat: 3 }],
    '选择1个友方骑兵单位：获得+3战力。', '羌胡劲骑，剽掠如风。'),
  sig('guo_si', '悍勇', 'ownUnit', [{ type: 'buff', flat: 2 }, { type: 'ward', value: 80 }],
    '选择1个友方存活单位：获得+2战力与80护盾。', '悍不畏死，进退如狼。'),
  sig('zhang_ji', '掠阵', 'enemyUnit', [{ type: 'damage', value: 150 }],
    '对1个敌方存活单位造成150点伤害。', '掠其军阵，断其锋矢。'),

  // ── 袁术阵营 ─────────────────────────────────────────────
  sig('yuan_shu', '僭号威福', 'none', [{ type: 'globalBuff', side: 'own', flat: 1 }],
    '计谋·可识破。己方所有已部署单位获得+1战力。', '得传国玉玺，遂有称帝之心。', true),
  sig('ji_ling', '三尖两刃', 'ownUnit', [{ type: 'buff', flat: 3 }],
    '选择1个友方存活单位：获得+3战力。', '挥三尖刀，为淮南之勇。'),
  sig('zhang_xun', '淮南宿将', 'ownCav', [{ type: 'buff', flat: 2 }, { type: 'ward', value: 100 }],
    '选择1个友方骑兵单位：获得+2战力与100护盾。', '久历行阵，临危不乱。'),
  sig('qiao_rui', '宿卫', 'ownInf', [{ type: 'buff', flat: 1 }, { type: 'ward', value: 150 }],
    '选择1个友方步兵单位：获得+1战力与150护盾。', '拱卫中军，死战不退。'),
  sig('lei_bo', '游击', 'enemyArm', [{ type: 'rowDamage', value: 70 }],
    '计谋·可识破。选择敌方有单位的1列：对该列每个敌方单位造成70点伤害。', '来去如风，掠其辎重。', true),
  sig('chen_lan', '劫粮', 'enemyUnit', [{ type: 'damage', value: 160 }],
    '对1个敌方存活单位造成160点伤害。', '断其粮道，军心自乱。'),
  sig('yan_xiang', '直谏', 'none', [{ type: 'draw', value: 1 }, { type: 'globalBuff', side: 'own', ward: 80 }],
    '抽1张牌，己方所有已部署单位获得80护盾。', '直言敢谏，不避权贵。'),
  sig('yang_hong', '权谋', 'enemyUnit', [{ type: 'buff', flat: -2 }],
    '选择1个敌方存活单位：获得-2战力。', '揣摩上意，谮害贤良。'),

  // ── 刘璋阵营 ─────────────────────────────────────────────
  sig('liu_zhang', '宽仁守土', 'ownUnit', [{ type: 'heal', value: 180 }, { type: 'buff', flat: 1 }],
    '选择1个友方存活单位：回复180名士兵，并获得+1战力。', '闭境自守，未识天下大势。'),
  sig('zhang_ren', '伏兵之计', 'enemyArm', [{ type: 'rowDamage', value: 90 }],
    '计谋·可识破。选择敌方有单位的1列：对该列每个敌方单位造成90点伤害。', '严整军阵，设伏待敌。', true),
  sig('yan_yan', '老当益壮', 'ownInf', [{ type: 'buff', flat: 3 }, { type: 'heal', value: 100 }],
    '选择1个友方步兵单位：获得+3战力并回复100名士兵。', '但有断头将军，无降将军。'),
  sig('wu_yi', '死守', 'ownUnit', [{ type: 'buff', flat: 2 }, { type: 'ward', value: 140 }],
    '选择1个友方存活单位：获得+2战力与140护盾。', '世受国恩，当以死报。'),
  sig('li_yan', '兴修水利', 'ownArm', [{ type: 'rowBuff', flat: 1, ward: 80 }],
    '选择己方有单位的1列：该列所有己方单位获得+1战力与80护盾。', '修堰筑堤，刚毅有干局。'),
  sig('zhang_song', '过目不忘', 'none', [{ type: 'draw', value: 2 }],
    '抽2张牌，受手牌上限约束。', '一览成诵，益州形势尽在胸中。'),
  sig('fa_zheng', '奇谋', 'enemyUnit', [{ type: 'damage', value: 190 }],
    '计谋·可识破。对1个敌方存活单位造成190点伤害。', '奇画策算，锋芒毕露。', true),
  sig('huang_quan', '忠谏守边', 'ownUnit', [{ type: 'buff', flat: 2 }, { type: 'ward', value: 100 }],
    '选择1个友方存活单位：获得+2战力与100护盾。', '守边有方，危难不移。')
];

export const CARD_DEFS: readonly CardDef[] = [...standard, ...signatures];
export const CARD_DEF_MAP: Record<string, CardDef> = Object.fromEntries(CARD_DEFS.map((c) => [c.id, c]));
export const SIGNATURE_DEFS: CardDef[] = signatures;

export function cardName(defId: string): string {
  return CARD_DEF_MAP[defId]?.name ?? defId;
}
