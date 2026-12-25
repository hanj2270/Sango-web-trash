import type { Arm, CityDef, FactionDef, OfficerDef, Terrain, Weather } from './types';

export const ARM_LABEL: Record<Arm, string> = { inf: '步兵', arc: '弓兵', cav: '骑兵' };
export const ARM_ORDER: Arm[] = ['inf', 'arc', 'cav'];
export const TERRAIN_LABEL: Record<Terrain, string> = {
  plain: '平原', hill: '丘陵', mountain: '山地', forest: '森林', river: '河流'
};
export const WEATHER_LABEL: Record<Weather, string> = {
  clear: '晴', rain: '雨', wind: '风', fog: '雾'
};
export const WEATHERS: Weather[] = ['clear', 'rain', 'wind', 'fog'];

export interface EnvironmentRule {
  title: string;
  arms: Record<Arm, number>;
  fire: number;
  text: string;
}

/** Shared battlefield multipliers. Both sides use exactly the same table. */
export const TERRAIN_RULES: Record<Terrain, EnvironmentRule> = {
  plain: { title: '一马平川', arms: { inf: 1, arc: 1, cav: 1.2 }, fire: 1, text: '骑兵+20%，火势如常。' },
  hill: { title: '层峦缓坡', arms: { inf: 1.15, arc: 1.05, cav: 0.95 }, fire: 1, text: '步兵+15%、弓兵+5%、骑兵−5%。' },
  mountain: { title: '峻岭关山', arms: { inf: 1.15, arc: 0.95, cav: 0.75 }, fire: 1, text: '步兵+15%、骑兵−25%、弓兵−5%。' },
  forest: { title: '密林深蔽', arms: { inf: 1.1, arc: 0.9, cav: 0.8 }, fire: 1.5, text: '步兵+10%、弓兵−10%、骑兵−20%；火攻伤害+50%。' },
  river: { title: '水泽纵横', arms: { inf: 0.95, arc: 1.1, cav: 0.8 }, fire: 0.5, text: '弓兵+10%、骑兵−20%、步兵−5%；火攻伤害−50%。' }
};

export const WEATHER_RULES: Record<Weather, EnvironmentRule> = {
  clear: { title: '天朗气清', arms: { inf: 1, arc: 1, cav: 1 }, fire: 1, text: '无额外修正。' },
  rain: { title: '烟雨湿弦', arms: { inf: 1, arc: 0.85, cav: 0.95 }, fire: 0.5, text: '弓兵−15%、骑兵−5%；火攻伤害−50%。' },
  wind: { title: '大风起兮', arms: { inf: 1, arc: 0.9, cav: 1.1 }, fire: 1.5, text: '骑兵+10%、弓兵−10%；火攻伤害+50%。' },
  fog: { title: '大雾弥漫', arms: { inf: 1, arc: 0.75, cav: 1 }, fire: 1, text: '弓兵−25%；火攻如常。' }
};

export const FACTIONS: FactionDef[] = [
  {
    id: 'cao', name: '曹操', short: '魏', rulerId: 'cao_cao', color: '#4a90d9', accent: '#b3dcff',
    motto: '任天下之智力，以道御之',
    description: '中原形胜之地，文武济济。牌组攻守均衡，曹操、郭嘉、荀彧各有策应。',
    arms: { inf: '青州步卒', arc: '强弩营', cav: '虎豹骑' }
  },
  {
    id: 'liu', name: '刘备', short: '蜀', rulerId: 'liu_bei', color: '#46a76b', accent: '#baf0ca',
    motto: '弘毅宽厚，知人待士',
    description: '关张赵皆万人敌，帷幄有徐庶。将领武力牌组厚实，仁德一牌可固三军。',
    arms: { inf: '玄德步卒', arc: '连弩营', cav: '龙骧骑' }
  },
  {
    id: 'sun', name: '孙策', short: '吴', rulerId: 'sun_ce', color: '#d9574f', accent: '#ffc2b7',
    motto: '江东子弟，多才俊',
    description: '水乡弓骑并重，周瑜火攻在河湖与风天可建奇功；鲁肃、张昭机制灵活。',
    arms: { inf: '乌程锐士', arc: '横江弩手', cav: '赤焰骁骑' }
  },
  {
    id: 'yuan', name: '袁绍', short: '冀', rulerId: 'yuan_shao', color: '#d6a845', accent: '#ffe6a6',
    motto: '四世三公，门生故吏遍天下',
    description: '河北带甲十余万，颜良文丑勇冠一时，田丰沮授审配各有所长。声势最盛。',
    arms: { inf: '河北步卒', arc: '先登弩手', cav: '并州骑兵' }
  },
  {
    id: 'biao', name: '刘表', short: '荆', rulerId: 'liu_biao', color: '#3fa7a1', accent: '#aff4e8',
    motto: '带甲十万，坐观中原',
    description: '荆襄水网与老将黄忠、魏延相得益彰。防守反击与点杀兼备。',
    arms: { inf: '荆州步卒', arc: '荆襄弓手', cav: '江陵铁骑' }
  },
  {
    id: 'dong', name: '董卓', short: '凉', rulerId: 'dong_zhuo', color: '#9270cf', accent: '#ddceff',
    motto: '西凉铁骑，纵横天下',
    description: '吕布武力无双，凉州铁骑强悍；然将领忠诚不齐。须因地制宜，莫让骑兵困于山林水泽。',
    arms: { inf: '飞熊步卒', arc: '西凉弓骑', cav: '并州狼骑' }
  },
  {
    id: 'shu', name: '袁术', short: '淮', rulerId: 'yuan_shu', color: '#e08052', accent: '#ffd1b3',
    motto: '据淮南富庶，图天下大位',
    description: '淮南富庶，纪灵等将足以守境。群策偏消耗与削弱，需善用经营弥补名将不足。',
    arms: { inf: '淮南步卒', arc: '江淮弓手', cav: '寿春铁骑' }
  },
  {
    id: 'yi', name: '刘璋', short: '益', rulerId: 'liu_zhang', color: '#d482a3', accent: '#ffd3e3',
    motto: '保境安民，天府自守',
    description: '蜀道艰险、沃野千里。张任、严颜、法正虽非最盛，地利与恢复牌可打持久战。',
    arms: { inf: '巴蜀步卒', arc: '无当弩手', cav: '锦帆骁骑' }
  }
];

const city = (id: string, name: string, region: string, terrain: Terrain, factionId: string, x: number, y: number, links: string[]): CityDef =>
  ({ id, name, region, terrain, factionId, x, y, links });

/** 24 commanderies. Coordinates are percent on the original ink map, not a real projection. */
export const CITIES: CityDef[] = [
  city('tianshui', '天水', '凉州', 'mountain', 'dong', 12, 34, ['changan', 'chengdu']),
  city('changan', '长安', '关中', 'plain', 'dong', 28, 34, ['tianshui', 'luoyang', 'chengdu']),
  city('luoyang', '洛阳', '司隶', 'hill', 'dong', 43, 35, ['changan', 'chenliu', 'xuchang', 'wancheng', 'jinyang']),
  city('jinyang', '晋阳', '并州', 'mountain', 'yuan', 43, 16, ['luoyang', 'yecheng']),
  city('yecheng', '邺城', '冀州', 'plain', 'yuan', 54, 22, ['jinyang', 'nanpi', 'puyang']),
  city('nanpi', '南皮', '幽冀', 'plain', 'yuan', 64, 12, ['yecheng', 'beihai']),
  city('beihai', '北海', '青州', 'hill', 'liu', 82, 23, ['nanpi', 'xiapi']),
  city('puyang', '濮阳', '兖州', 'plain', 'cao', 65, 31, ['yecheng', 'chenliu', 'xiaopei']),
  city('chenliu', '陈留', '兖州', 'plain', 'cao', 57, 37, ['puyang', 'luoyang', 'xuchang']),
  city('xuchang', '许昌', '豫州', 'plain', 'cao', 50, 47, ['chenliu', 'luoyang', 'runan', 'wancheng']),
  city('xiaopei', '小沛', '徐州', 'plain', 'liu', 72, 42, ['puyang', 'xiapi', 'shouchun']),
  city('xiapi', '下邳', '徐州', 'river', 'liu', 79, 51, ['xiaopei', 'beihai', 'shouchun']),
  city('wancheng', '宛城', '荆州', 'hill', 'shu', 35, 49, ['luoyang', 'xuchang', 'runan', 'xiangyang']),
  city('runan', '汝南', '豫州', 'plain', 'shu', 58, 56, ['xuchang', 'wancheng', 'shouchun']),
  city('shouchun', '寿春', '淮南', 'river', 'shu', 71, 58, ['runan', 'xiaopei', 'xiapi', 'jianye']),
  city('xiangyang', '襄阳', '荆州', 'river', 'biao', 35, 62, ['wancheng', 'jiangling']),
  city('jiangling', '江陵', '荆州', 'river', 'biao', 46, 69, ['xiangyang', 'changsha', 'jiangzhou', 'jianye']),
  city('changsha', '长沙', '荆州', 'forest', 'biao', 50, 82, ['jiangling', 'kuaiji']),
  city('chengdu', '成都', '益州', 'plain', 'yi', 13, 63, ['changan', 'tianshui', 'zitong', 'jiangzhou']),
  city('zitong', '梓潼', '益州', 'mountain', 'yi', 25, 52, ['chengdu', 'jiangzhou']),
  city('jiangzhou', '江州', '益州', 'hill', 'yi', 20, 78, ['chengdu', 'zitong', 'jiangling']),
  city('jianye', '建业', '扬州', 'river', 'sun', 80, 66, ['shouchun', 'wujun', 'jiangling']),
  city('wujun', '吴郡', '扬州', 'river', 'sun', 86, 76, ['jianye', 'kuaiji']),
  city('kuaiji', '会稽', '扬州', 'forest', 'sun', 80, 86, ['wujun', 'changsha'])
];

interface OfficerRow {
  faction: string;
  city: string;
  officer: OfficerDef;
}

const o = (
  id: string, name: string, factionId: string, cityId: string, title: string,
  wu: number, zhi: number, lead: number, pol: number, cha: number, loyal: number, bio: string
): OfficerRow => ({
  faction: factionId, city: cityId,
  officer: { id, name, factionId, title, stats: { wu, zhi, lead, pol, cha, loyal }, signatureId: `sig_${id}`, bio }
});

/** 64 original officers: values are this game's own balance table, not ROM extraction. */
export const OFFICER_ROWS: OfficerRow[] = [
  // 曹操
  o('cao_cao', '曹操', 'cao', 'xuchang', '魏武', 72, 91, 96, 94, 96, 100, '乱世之奸雄，治世之能臣。雄略兼具，可统可谋。'),
  o('xiahou_dun', '夏侯惇', 'cao', 'chenliu', '盲侯', 90, 63, 88, 77, 80, 100, '拔矢啖睛，刚烈勇毅，深受士卒爱戴。'),
  o('xiahou_yuan', '夏侯渊', 'cao', 'puyang', '虎步关右', 92, 68, 89, 67, 75, 100, '善千里奔袭，三日五百，六日一千。'),
  o('cao_ren', '曹仁', 'cao', 'chenliu', '天人将军', 89, 70, 91, 69, 75, 100, '曹氏宗亲第一名将，守城如铁壁。'),
  o('xun_yu', '荀彧', 'cao', 'puyang', '王佐之才', 35, 96, 76, 98, 94, 100, '居中持重，为曹操规划根本。'),
  o('guo_jia', '郭嘉', 'cao', 'chenliu', '鬼才', 32, 98, 80, 88, 83, 100, '洞察人心，料事如神，惜乎早逝。'),
  o('xu_chu', '许褚', 'cao', 'xuchang', '虎痴', 96, 36, 78, 30, 55, 100, '勇力绝人，常侍曹操左右。'),
  o('dian_wei', '典韦', 'cao', 'xuchang', '古之恶来', 95, 32, 75, 28, 58, 100, '双戟卫主，忠心不二。'),

  // 刘备
  o('liu_bei', '刘备', 'liu', 'xiapi', '昭烈', 75, 78, 87, 85, 98, 100, '以仁德聚人心，百折而不挠。'),
  o('guan_yu', '关羽', 'liu', 'xiapi', '美髯公', 97, 76, 96, 62, 89, 100, '威震华夏，万人之敌，义薄云天。'),
  o('zhang_fei', '张飞', 'liu', 'xiaopei', '万人敌', 98, 42, 89, 32, 58, 100, '据水断桥，当阳一喝退千军。'),
  o('zhao_yun', '赵云', 'liu', 'beihai', '常胜将军', 96, 78, 93, 66, 88, 100, '浑身是胆，长坂坡七进七出。'),
  o('xu_shu', '徐庶', 'liu', 'beihai', '单福', 68, 91, 85, 84, 86, 95, '士元之友，走马荐贤，亦有破阵之谋。'),
  o('jian_yong', '简雍', 'liu', 'xiaopei', '昭德将军', 35, 78, 65, 80, 84, 95, '少与刘备有旧，善以谐语游说。'),
  o('mi_zhu', '糜竺', 'liu', 'xiapi', '安汉将军', 24, 72, 58, 89, 82, 100, '徐州豪商，散尽家财资助刘备。'),
  o('sun_qian', '孙乾', 'liu', 'xiaopei', '秉忠将军', 28, 76, 64, 84, 83, 95, '雍容风议，为刘备往来诸侯。'),

  // 孙策
  o('sun_ce', '孙策', 'sun', 'jianye', '小霸王', 96, 76, 92, 67, 94, 100, '转斗千里，尽有江东，英锐少年。'),
  o('zhou_yu', '周瑜', 'sun', 'jianye', '美周郎', 78, 97, 94, 91, 92, 100, '雄姿英发，赤壁一炬，天下三分。'),
  o('cheng_pu', '程普', 'sun', 'wujun', '荡寇将军', 85, 74, 86, 72, 78, 98, '历事三主，江表虎臣，老而弥坚。'),
  o('huang_gai', '黄盖', 'sun', 'wujun', '轻舟焚舰', 86, 72, 85, 70, 79, 98, '赤壁苦肉诈降，火烧曹军连环船。'),
  o('han_dang', '韩当', 'sun', 'wujun', '江表虎臣', 83, 63, 80, 61, 69, 98, '便弓马，有膂力，从孙坚征伐四方。'),
  o('taishi_ci', '太史慈', 'sun', 'kuaiji', '神射', 94, 76, 88, 61, 78, 95, '猿臂善射，弦不虚发，信义笃烈。'),
  o('zhang_zhao', '张昭', 'sun', 'jianye', '江东文胆', 30, 88, 69, 94, 85, 98, '受遗辅政，英俊之才，胆气壮烈。'),
  o('lu_su', '鲁肃', 'sun', 'kuaiji', '大都督', 45, 94, 81, 93, 90, 98, '思度弘远，力主孙刘联盟。'),

  // 袁绍
  o('yuan_shao', '袁绍', 'yuan', 'yecheng', '河北之主', 74, 78, 88, 82, 92, 100, '四世三公之后，虎踞河北，带甲甚众。'),
  o('yan_liang', '颜良', 'yuan', 'nanpi', '河北上将', 95, 44, 85, 35, 58, 98, '勇冠三军，袁绍倚为先锋。'),
  o('wen_chou', '文丑', 'yuan', 'nanpi', '河北上将', 94, 38, 84, 31, 50, 98, '与颜良齐名，勇力绝伦。'),
  o('zhang_he', '张郃', 'yuan', 'jinyang', '儁乂', 92, 77, 91, 68, 76, 90, '善处营陈，料战势地形无不如计。'),
  o('gao_lan', '高览', 'yuan', 'jinyang', '河北名将', 86, 66, 83, 55, 66, 90, '与张郃齐名，淳于琼等皆在其下。'),
  o('tian_feng', '田丰', 'yuan', 'yecheng', '刚直谋臣', 45, 96, 74, 91, 80, 98, '博学多识，刚直敢谏，善谋大势。'),
  o('ju_shou', '沮授', 'yuan', 'yecheng', '监军', 42, 95, 81, 92, 85, 100, '监统内外，威震三军，谋定后动。'),
  o('shen_pei', '审配', 'yuan', 'jinyang', '忠烈', 54, 87, 79, 86, 72, 100, '持重死守，气节不屈。'),

  // 刘表
  o('liu_biao', '刘表', 'biao', 'xiangyang', '荆襄牧守', 52, 76, 78, 85, 90, 100, '八俊之一，单骑入荆州，保境安民十九年。'),
  o('huang_zhong', '黄忠', 'biao', 'jiangling', '百步穿杨', 96, 73, 90, 58, 78, 95, '老当益壮，箭术无双，常先登陷阵。'),
  o('wei_yan', '魏延', 'biao', 'changsha', '奇兵', 93, 70, 87, 54, 64, 82, '善养士卒，勇猛过人，喜出奇谋。'),
  o('wen_pin', '文聘', 'biao', 'jiangling', '坚壁将军', 85, 72, 86, 70, 74, 96, '守江夏数十年，威恩并著，敌不敢犯。'),
  o('kuai_liang', '蒯良', 'biao', 'xiangyang', '雍季之谋', 35, 92, 68, 93, 80, 98, '荆州名士，深通权变，谋有远近。'),
  o('kuai_yue', '蒯越', 'biao', 'xiangyang', '度势', 38, 93, 72, 92, 82, 98, '蒯良之弟，识度博通，善度形势。'),
  o('huang_zu', '黄祖', 'biao', 'changsha', '江夏太守', 76, 54, 76, 56, 55, 90, '据守江夏，水军颇有战力。'),
  o('cai_mao', '蔡瑁', 'biao', 'changsha', '水军都督', 68, 70, 78, 76, 68, 85, '久在荆州，熟知水军事宜。'),

  // 董卓
  o('dong_zhuo', '董卓', 'dong', 'changan', '凉州之雄', 86, 66, 84, 44, 32, 100, '少好侠，膂力过人；专权暴虐，天下共讨。'),
  o('lv_bu', '吕布', 'dong', 'luoyang', '飞将', 100, 31, 90, 18, 44, 55, '骁勇绝伦，辕门射戟；然轻狡反复。'),
  o('li_ru', '李儒', 'dong', 'changan', '鸩毒谋士', 38, 96, 70, 90, 55, 100, '董卓女婿，狡黠多谋，行事狠辣。'),
  o('jia_xu', '贾诩', 'dong', 'changan', '毒士', 42, 98, 86, 93, 70, 78, '算无遗策，经达权变，明哲保身。'),
  o('hua_xiong', '华雄', 'dong', 'luoyang', '先锋都督', 91, 44, 82, 32, 50, 90, '西凉猛将，斩将夺锐，威镇汜水。'),
  o('li_jue', '李傕', 'dong', 'tianshui', '飞熊统领', 82, 58, 80, 48, 46, 85, '善用兵，凉州劲旅，性残忍。'),
  o('guo_si', '郭汜', 'dong', 'tianshui', '悍将', 81, 50, 77, 40, 42, 82, '凉州悍将，与李傕共掌西凉余部。'),
  o('zhang_ji', '张济', 'dong', 'tianshui', '掠阵', 79, 62, 82, 58, 62, 88, '凉州宿将，处事尚有分寸。'),

  // 袁术
  o('yuan_shu', '袁术', 'shu', 'shouchun', '仲家', 58, 66, 72, 64, 62, 100, '袁氏嫡子，据淮南富庶，野心甚大。'),
  o('ji_ling', '纪灵', 'shu', 'runan', '三尖刀', 88, 64, 82, 55, 68, 95, '袁术麾下第一大将，使三尖两刃刀。'),
  o('zhang_xun', '张勋', 'shu', 'runan', '淮南宿将', 78, 61, 78, 60, 62, 90, '久历行阵，袁术称帝时任大将军。'),
  o('qiao_rui', '桥蕤', 'shu', 'wancheng', '宿卫', 73, 54, 72, 58, 60, 88, '忠心宿将，守御中军。'),
  o('lei_bo', '雷薄', 'shu', 'wancheng', '游击', 72, 48, 68, 42, 46, 80, '率轻兵游击，来去飘忽。'),
  o('chen_lan', '陈兰', 'shu', 'wancheng', '劫粮', 70, 52, 69, 45, 45, 80, '善袭粮道，断敌补给。'),
  o('yan_xiang', '阎象', 'shu', 'shouchun', '直谏', 36, 85, 63, 86, 72, 95, '曾谏袁术勿僭号，是淮南少有的直臣。'),
  o('yang_hong', '杨弘', 'shu', 'shouchun', '权谋', 30, 80, 58, 78, 66, 85, '袁术亲信，多权谋。'),

  // 刘璋
  o('liu_zhang', '刘璋', 'yi', 'chengdu', '益州牧', 42, 64, 66, 78, 76, 100, '闇弱而宽仁，据天府之地自守。'),
  o('zhang_ren', '张任', 'yi', 'zitong', '伏兵', 87, 82, 88, 66, 74, 100, '益州名将，有胆勇，善设伏。'),
  o('yan_yan', '严颜', 'yi', 'zitong', '老将', 86, 72, 86, 70, 78, 100, '巴郡太守，老当益壮，宁为断头将军。'),
  o('wu_yi', '吴懿', 'yi', 'jiangzhou', '国舅', 82, 70, 84, 72, 74, 95, '刘璋之兄，世为益州大族，稳重能战。'),
  o('li_yan', '李严', 'yi', 'zitong', '才干', 78, 82, 83, 86, 74, 90, '有才干，能理民事，亦能统军。'),
  o('zhang_song', '张松', 'yi', 'chengdu', '过目不忘', 25, 88, 55, 84, 72, 70, '其貌不扬而博闻强记，过目成诵。'),
  o('fa_zheng', '法正', 'yi', 'chengdu', '奇谋', 46, 96, 83, 88, 74, 85, '笑里藏刀，奇谋百出，见识过人。'),
  o('huang_quan', '黄权', 'yi', 'jiangzhou', '忠谏', 68, 86, 82, 86, 80, 98, '文武兼资，守边有方，忠谏不移。')
];

export const OFFICER_DEFS: Record<string, OfficerDef> = Object.fromEntries(OFFICER_ROWS.map((r) => [r.officer.id, r.officer]));
export const OFFICER_IDS_BY_FACTION: Record<string, string[]> = Object.fromEntries(
  FACTIONS.map((f) => [f.id, OFFICER_ROWS.filter((r) => r.faction === f.id).map((r) => r.officer.id)])
);
export const INITIAL_CITY_OFFICERS: Record<string, string[]> = Object.fromEntries(
  CITIES.map((c) => [c.id, OFFICER_ROWS.filter((r) => r.city === c.id).map((r) => r.officer.id)])
);

export interface CitySeed {
  agri: number; commerce: number; defense: number; order: number; population: number; training: number;
  troops: { inf: number; arc: number; cav: number };
}

export const CITY_SEEDS: Record<string, CitySeed> = {
  xuchang: { agri: 62, commerce: 68, defense: 55, order: 78, population: 65000, training: 65, troops: { inf: 2200, arc: 1400, cav: 1000 } },
  chenliu: { agri: 58, commerce: 62, defense: 48, order: 72, population: 56000, training: 62, troops: { inf: 2000, arc: 1200, cav: 1100 } },
  puyang: { agri: 55, commerce: 52, defense: 45, order: 70, population: 48000, training: 60, troops: { inf: 1900, arc: 1200, cav: 800 } },
  xiapi: { agri: 60, commerce: 58, defense: 52, order: 80, population: 60000, training: 62, troops: { inf: 2200, arc: 1300, cav: 1000 } },
  xiaopei: { agri: 54, commerce: 50, defense: 42, order: 74, population: 45000, training: 58, troops: { inf: 1800, arc: 1100, cav: 700 } },
  beihai: { agri: 52, commerce: 54, defense: 40, order: 76, population: 40000, training: 56, troops: { inf: 1700, arc: 1200, cav: 600 } },
  jianye: { agri: 65, commerce: 68, defense: 58, order: 78, population: 68000, training: 66, troops: { inf: 2000, arc: 1700, cav: 1200 } },
  wujun: { agri: 62, commerce: 64, defense: 50, order: 76, population: 58000, training: 62, troops: { inf: 1800, arc: 1500, cav: 1000 } },
  kuaiji: { agri: 55, commerce: 56, defense: 42, order: 74, population: 46000, training: 58, troops: { inf: 1700, arc: 1400, cav: 800 } },
  yecheng: { agri: 68, commerce: 64, defense: 60, order: 75, population: 70000, training: 68, troops: { inf: 2300, arc: 1400, cav: 1400 } },
  nanpi: { agri: 58, commerce: 55, defense: 48, order: 68, population: 52000, training: 64, troops: { inf: 1900, arc: 1200, cav: 1200 } },
  jinyang: { agri: 52, commerce: 48, defense: 55, order: 68, population: 42000, training: 66, troops: { inf: 1600, arc: 1000, cav: 1300 } },
  xiangyang: { agri: 62, commerce: 66, defense: 56, order: 78, population: 64000, training: 62, troops: { inf: 2000, arc: 1600, cav: 1100 } },
  jiangling: { agri: 58, commerce: 60, defense: 46, order: 74, population: 52000, training: 60, troops: { inf: 1900, arc: 1400, cav: 900 } },
  changsha: { agri: 54, commerce: 50, defense: 40, order: 72, population: 44000, training: 56, troops: { inf: 1700, arc: 1200, cav: 800 } },
  changan: { agri: 58, commerce: 54, defense: 60, order: 45, population: 52000, training: 68, troops: { inf: 2100, arc: 1100, cav: 1600 } },
  luoyang: { agri: 50, commerce: 46, defense: 50, order: 42, population: 48000, training: 65, troops: { inf: 1800, arc: 1000, cav: 1600 } },
  tianshui: { agri: 45, commerce: 42, defense: 46, order: 55, population: 36000, training: 62, troops: { inf: 1600, arc: 900, cav: 1100 } },
  shouchun: { agri: 54, commerce: 58, defense: 48, order: 62, population: 52000, training: 55, troops: { inf: 1900, arc: 1200, cav: 900 } },
  runan: { agri: 50, commerce: 52, defense: 40, order: 64, population: 46000, training: 52, troops: { inf: 1800, arc: 1100, cav: 800 } },
  wancheng: { agri: 48, commerce: 50, defense: 44, order: 62, population: 44000, training: 56, troops: { inf: 1700, arc: 1100, cav: 1000 } },
  chengdu: { agri: 68, commerce: 62, defense: 58, order: 82, population: 72000, training: 60, troops: { inf: 2000, arc: 1500, cav: 900 } },
  zitong: { agri: 52, commerce: 48, defense: 60, order: 78, population: 42000, training: 62, troops: { inf: 1900, arc: 1000, cav: 900 } },
  jiangzhou: { agri: 50, commerce: 54, defense: 42, order: 80, population: 46000, training: 56, troops: { inf: 1800, arc: 1300, cav: 700 } }
};

export const FACTIONS_BY_ID: Record<string, FactionDef> = Object.fromEntries(FACTIONS.map((f) => [f.id, f]));
export const CITIES_BY_ID: Record<string, CityDef> = Object.fromEntries(CITIES.map((c) => [c.id, c]));

export function neighborsOf(cityId: string): string[] {
  return CITIES_BY_ID[cityId]?.links ?? [];
}
