const SYSTEM_SNAPSHOT_DATE = "2026-04-30";
const SYSTEM_SNAPSHOT_TIMESTAMP = Date.parse("2026-04-30T12:00:00+08:00");

const baseParks = [
  {
    id: "dashushan",
    name: "大蜀山国家森林公园",
    district: "蜀山区",
    location: { lat: 31.84189167, lng: 117.17196111 },
    baseSeverity: 1,
    bestTime: "晴天午后和山脚林缘仍值得复核",
    treeProfile:
      "按 2026-04-30 基线，合肥已进入杨絮主导时段，但大蜀山公开近况未见强飞絮线索；山体开阔、林冠遮挡和风道扩散会削弱体感，山脚林缘仍按低风险复核。",
    riskTags: ["未见近期强线索", "山地风道扩散", "低风险基线"],
    highlights: ["森林步道", "相对友好"]
  },
  {
    id: "binhulinhai",
    name: "滨湖国家森林公园",
    district: "包河区",
    location: { lat: 31.72153611, lng: 117.38811111 },
    baseSeverity: 4,
    bestTime: "晴天午前后和有风时段需重点规避",
    treeProfile:
      "按 2026-04-30 基线，合肥杨絮多在 4 月中下旬至 5 月出现；滨湖国家森林公园公开资料显示上层林木以杨树为主，叠加湖岸湿地、连续林缘和骑行迎风路段，继续按高风险处理。",
    riskTags: ["杨树占比较高", "林缘与湖岸连续", "高风险基线"],
    highlights: ["森林骑行", "近期反例"]
  },
  {
    id: "tianehu",
    name: "天鹅湖人工沙滩",
    district: "蜀山区",
    location: { lat: 31.80879722, lng: 117.22727778 },
    baseSeverity: 1,
    bestTime: "晴天 10:00-16:00 更易感知",
    treeProfile:
      "按 2026-04-30 基线，天鹅湖人工沙滩未见近期直接飞絮报道；空间开阔、湖面扩散较强，但环湖绿化和风道会把周边杨柳絮带到滨水空间，整体偏轻，起风时局部增强。",
    riskTags: ["湖岸风道", "开阔空间扩散", "预测低风险"],
    highlights: ["人工沙滩", "城市湖景"]
  },
  {
    id: "tangxihe",
    name: "塘西河公园",
    district: "包河区",
    location: { lat: 31.7276, lng: 117.3028 },
    baseSeverity: 3,
    bestTime: "晴天午后、河道有风和背风转角更值得规避",
    treeProfile:
      "按 2026-04-30 基线，合肥杨絮仍处于高关注时段；塘西河为河岸绿带与开阔风道组合，历史公开内容也提到春季杨柳絮，河岸、桥下和背风转角仍需按中高风险处理。",
    riskTags: ["历史公开反例", "河岸风道", "中高风险基线"],
    highlights: ["滨水步道", "公开反例"]
  },
  {
    id: "xiaoyaojin",
    name: "逍遥津公园",
    district: "庐阳区",
    location: { lat: 31.86894444, lng: 117.29500833 },
    baseSeverity: 2,
    bestTime: "晴天 10:00-16:00 需留意湖边",
    treeProfile:
      "按 2026-04-30 基线，逍遥津未见近期强飞絮个案，但老城公园的水系、老树群和湖边停留空间仍具备飞絮聚集条件；柳絮期接近尾段，杨絮和梧桐绒仍需保守关注。",
    riskTags: ["老树群", "园林水系", "中风险基线"],
    highlights: ["历史园林", "湖边复核"]
  },
  {
    id: "xinghua",
    name: "杏花公园",
    district: "庐阳区",
    location: { lat: 31.86888889, lng: 117.27303889 },
    baseSeverity: 1,
    bestTime: "晴天午后仍可关注树下与围合区",
    treeProfile:
      "按 2026-04-30 基线，杏花公园未见近期明显飞絮反例，且公开治理信息显示抑絮措施可降低杨树飞絮；仍不等于全园无絮，围合空间和树下区域按低风险复核。",
    riskTags: ["治理示范点", "围合空间", "低风险基线"],
    highlights: ["早春花开", "治理样本"]
  },
  {
    id: "yuanboyuan",
    name: "骆岗公园（园博园）",
    district: "包河区",
    location: { lat: 31.77998611, lng: 117.30604444 },
    baseSeverity: 2,
    bestTime: "全天整体可去，晴天午后避开水岸杨柳和背风绿带",
    treeProfile:
      "按 2026-04-30 基线，骆岗公园与园博园合并处理。2026 合肥春季赏花资料直接以“拂堤杨柳”描述骆岗，说明水岸杨柳存在；但园区开阔、花海草坪占比高，整体上调为中低风险。",
    riskTags: ["水岸杨柳线索", "大空间分散", "中低风险基线"],
    highlights: ["大空间分散", "相对友好"]
  },
  {
    id: "baogong",
    name: "包公园",
    district: "包河区",
    location: { lat: 31.85672778, lng: 117.29473611 },
    baseSeverity: 3,
    bestTime: "晴天 10:00-16:00 不建议久留树下与湖边",
    treeProfile:
      "按 2026-04-30 基线，2024 年包公园曾有柳絮“跟下雪似地往下飞”的实地报道，且园内水边柳树明确；2026 年全市飞絮仍明显，湖岸树阵、长椅和背风停留区继续按中高风险处理。",
    riskTags: ["包公园实地反例", "湖岸柳树", "中高风险基线"],
    highlights: ["历史景区", "公开反例"]
  },
  {
    id: "zhiwuyuan",
    name: "合肥植物园",
    district: "蜀山区",
    location: { lat: 31.87403333, lng: 117.20141111 },
    baseSeverity: 1,
    bestTime: "晴天午后更易在片林边缘感知",
    treeProfile:
      "按 2026-04-30 基线，合肥植物园近期公开内容主要集中在赏花，未见直接飞絮反馈；园区树种丰富、片林和水边空间较多，林缘风口和集中乔木区按低风险偏上复核。",
    riskTags: ["片林风口", "树种丰富", "预测低-中风险"],
    highlights: ["植物观赏", "片林边缘复核"]
  },
  {
    id: "nanyanhu",
    name: "南艳湖公园",
    district: "蜀山区",
    location: { lat: 31.7641, lng: 117.262375 },
    baseSeverity: 1,
    bestTime: "晴天有风时段仍建议优先走开阔区域",
    treeProfile:
      "按 2026-04-30 基线，南艳湖未见近期飞絮反例，公开春季资料以梅花、海棠、桃花等观花点为主；湖岸风道可能带来外源飞絮，整体仍按低风险处理。",
    riskTags: ["用户反馈偏低", "湖岸风道", "低风险基线"],
    highlights: ["环湖步道", "相对友好"]
  },
  {
    id: "shaquanhu",
    name: "少荃湖湿地公园",
    district: "瑶海区",
    location: { lat: 31.9533, lng: 117.382975 },
    baseSeverity: 2,
    bestTime: "晴天午后和栈道有风时更值得观察",
    treeProfile:
      "按 2026-04-30 基线，少荃湖近期公开资料主要指向湿地与油菜花等春游信息，未见直接飞絮反例；湿地、湖岸和连续植被带会在栈道、背风湾聚集外源飞絮，维持中等风险。",
    riskTags: ["湿地植被带", "背风湾", "结构性预测"],
    highlights: ["湿地景观", "栈道复核"]
  },
  {
    id: "taochonghu",
    name: "陶冲湖公园",
    district: "瑶海区",
    location: { lat: 31.93126389, lng: 117.32988333 },
    baseSeverity: 3,
    bestTime: "露营、草坪活动区和湖边绿带需优先留意",
    treeProfile:
      "按 2026-04-30 基线，陶冲湖曾有“公园柳絮”相关公开摘要线索，且湖边绿带、露营草坪和开阔风道容易放大体感；近期缺少可核验强反例，按较重但非最高风险处理。",
    riskTags: ["公开提及线索", "露营草坪区域", "较重风险基线"],
    highlights: ["露营", "已出现公开提及"]
  },
  {
    id: "shuxihu",
    name: "蜀西湖公园",
    district: "蜀山区",
    location: { lat: 31.83835833, lng: 117.12349444 },
    baseSeverity: 2,
    bestTime: "4 月中下旬后建议继续追踪",
    treeProfile:
      "按 2026-04-30 基线，蜀西湖出现在 2026 合肥春季赏花资料中，但未见近期飞絮实地反例；因其属于治理关注区且临水开放带明显，继续按中等风险保守处理。",
    riskTags: ["治理区域", "临水开放带", "中风险基线"],
    highlights: ["治理关注区", "蜀山区湖景"]
  }
];

const seedReports = [
  {
    id: "research-1",
    parkId: "dashushan",
    severity: 1,
    phenomenonLabel: "近期低风险复核",
    content:
      "系统基线固定到 2026-04-30。近期全市处于杨絮高关注时段，但大蜀山未检索到 2026 年强飞絮个案；结合山地开阔、林冠遮挡和既往用户偏友好反馈，按低风险复核。",
    authorName: "研究整理",
    images: []
  },
  {
    id: "research-2",
    parkId: "binhulinhai",
    severity: 4,
    phenomenonLabel: "杨絮高风险",
    content:
      "系统基线固定到 2026-04-30。合肥晚报 2026-04-16 报道全市飞絮明显，杨絮多在 4 月中下旬至 5 月；滨湖国家森林公园资料显示上层林木以杨树为主，继续按高风险处理。",
    authorName: "研究整理",
    images: []
  },
  {
    id: "research-3",
    parkId: "tianehu",
    severity: 1,
    phenomenonLabel: "无新增证据",
    content:
      "系统基线固定到 2026-04-30。未检索到天鹅湖人工沙滩近期直接飞絮报道；考虑环湖绿化和湖面风道会带入周边飞絮，按轻度风险处理。",
    authorName: "研究整理",
    images: []
  },
  {
    id: "research-4",
    parkId: "tangxihe",
    severity: 3,
    phenomenonLabel: "历史公开反例",
    content:
      "系统基线固定到 2026-04-30。合肥当前仍处杨絮高关注期，塘西河历史公开内容提到春季杨柳絮，河岸绿带和风道会放大体感，按中高风险处理。",
    authorName: "研究整理",
    images: []
  },
  {
    id: "research-5",
    parkId: "xiaoyaojin",
    severity: 2,
    phenomenonLabel: "结构性中风险",
    content:
      "系统基线固定到 2026-04-30。未检索到逍遥津近期强飞絮个案，但老树群、水系和湖边停留空间具备聚集条件；柳絮期接近尾段，杨絮和梧桐绒仍按中风险关注。",
    authorName: "研究整理",
    images: []
  },
  {
    id: "research-6",
    parkId: "xinghua",
    severity: 1,
    phenomenonLabel: "治理示范",
    content:
      "系统基线固定到 2026-04-30。杏花公园未检索到近期明显飞絮反例，公开治理信息显示抑絮措施可降低杨树飞絮；围合空间和树下区域仍按低风险复核。",
    authorName: "研究整理",
    images: []
  },
  {
    id: "research-7",
    parkId: "yuanboyuan",
    severity: 2,
    phenomenonLabel: "水岸杨柳线索",
    content:
      "系统基线固定到 2026-04-30。骆岗公园与园博园合并处理；2026 合肥春季赏花资料以“拂堤杨柳”描述骆岗，确认水岸杨柳线索，但园区开阔，按中低风险处理。",
    authorName: "研究整理",
    images: []
  },
  {
    id: "research-8",
    parkId: "baogong",
    severity: 3,
    phenomenonLabel: "包公园实地反例",
    content:
      "系统基线固定到 2026-04-30。2024 年包公园曾有柳絮“跟下雪似地往下飞”的实地报道，且园内水边柳树明确；叠加 2026 年全市飞絮明显，按中高风险处理。",
    authorName: "研究整理",
    images: []
  },
  {
    id: "research-9",
    parkId: "zhiwuyuan",
    severity: 1,
    phenomenonLabel: "片林与水边关注",
    content:
      "系统基线固定到 2026-04-30。合肥植物园近期公开内容仍以赏花信息为主，缺少直接飞絮反馈；片林边缘、水边风口和集中乔木区仍按低风险偏上复核。",
    authorName: "研究整理",
    images: []
  },
  {
    id: "research-10",
    parkId: "nanyanhu",
    severity: 1,
    phenomenonLabel: "用户反馈偏低",
    content:
      "系统基线固定到 2026-04-30。南艳湖未检索到近期飞絮反例，公开春季资料以观花信息为主；湖岸风道可能带来外源飞絮，整体仍按低风险处理。",
    authorName: "研究整理",
    images: []
  },
  {
    id: "research-11",
    parkId: "shaquanhu",
    severity: 2,
    phenomenonLabel: "结构性中等风险",
    content:
      "系统基线固定到 2026-04-30。少荃湖近期公开资料主要指向湿地与油菜花等春游信息，缺少直接飞絮反例；湿地、湖岸和背风湾结构仍按中等风险保守预估。",
    authorName: "研究整理",
    images: []
  },
  {
    id: "research-12",
    parkId: "taochonghu",
    severity: 3,
    phenomenonLabel: "较重风险线索",
    content:
      "系统基线固定到 2026-04-30。陶冲湖曾有“公园柳絮”相关公开摘要线索，湖边绿带、露营草坪和开阔风道容易放大体感；近期缺少强反例，按较重风险处理。",
    authorName: "研究整理",
    images: []
  },
  {
    id: "research-13",
    parkId: "shuxihu",
    severity: 2,
    phenomenonLabel: "治理区域",
    content:
      "系统基线固定到 2026-04-30。蜀西湖出现在 2026 合肥春季赏花资料中，未见近期飞絮实地反例；因属于治理关注区且临水开放带明显，继续按中等风险处理。",
    authorName: "研究整理",
    images: []
  }
];

module.exports = {
  baseParks,
  seedReports,
  SYSTEM_SNAPSHOT_DATE,
  SYSTEM_SNAPSHOT_TIMESTAMP
};
