import Link from "next/link";
import { Icon } from "@/components/icon";

const dailySteps = [
  { title: "1. 先看我的客户", text: "销售员每天先处理我的客户、重要客户和右上角漏跟提醒，优先处理今日应跟进和已超时客户。", href: "/my-customers" },
  { title: "2. 新客户及时补资料", text: "录入或领取客户后，尽量补齐电话、微信、单位、收入、公积金、负债、客户等级和来源。资料越完整，AI 分析越准。", href: "/customers/manage" },
  { title: "3. 每次沟通必须写跟进", text: "电话、微信、面谈、资料沟通、方案沟通都要提交跟进记录，并设置下次跟进时间，避免客户漏掉。", href: "/follow-ups" },
  { title: "4. 重点客户要持续推进", text: "已接通、已加微信、已提供资料、已约面谈的客户，要尽快推进资料收集、征信评估、方案匹配和银行进件。", href: "/important-customers" },
];

const leakRules = [
  "第 1 天：新数据如果还没跟进出来，必须有 8 次有效触达尝试。",
  "第 2 天：仍未跟出来，早上 09:00-12:00 跟进 1 次，晚上 18:00-21:00 跟进 1 次。",
  "第 3 天：继续早晚各跟 1 次。",
  "第 4 天：仍未有效跟出，系统提示主管考虑换人跟进或转入再分配池。",
];

const effectiveResults = [
  "已接通并沟通需求", "已加微信", "微信已回复", "已提供资料", "已约面谈",
  "已到店 / 到现场", "明确拒绝", "空号", "停机", "不符合",
];

const managerRules = [
  "管理员：查看全部员工、全部客户、全部销售数据。",
  "主管：查看自己和直属下属客户，不能把同部门所有人自动当下属。",
  "销售：只看自己负责的客户，不能查看其他员工数据。",
  "再分配客户：用于离职、待分配、长时间未跟进或主管回收的客户。",
];

const aiRules = [
  "客户资料越完整，DeepSeek 给出的打法越贴近真实业务。",
  "AI 输出重点不是报告，而是告诉销售：客户现在什么情况、电话怎么聊、微信怎么发、必须补问什么。",
  "AI 话术可以提“年化 4 左右方向”，但必须以征信、收入、负债、公积金和资料为前提。",
  "禁止承诺包过、保证下款、内部关系、特殊通道或建议客户隐瞒资料。",
];

export default function Page() {
  return <>
    <div className="page-heading">
      <div><span className="eyebrow">系统使用说明</span><h2>操作指南</h2><p>给业务员、主管和管理员看的 CRM 工作流程说明。</p></div>
      <Link className="primary" href="/customers/manage"><Icon name="plus" size={16}/>录入客户</Link>
    </div>

    <section className="guide-hero panel">
      <div>
        <span className="eyebrow">盈川 CRM 工作原则</span>
        <h3>先防漏跟，再提成交</h3>
        <p>系统不是单纯记录客户，而是帮团队看清：新数据有没有打够、客户有没有跟出来、业务员有没有执行到位、主管什么时候该介入。</p>
      </div>
      <div className="guide-hero-card">
        <strong>核心闭环</strong>
        <p>客户进入 → 分配负责人 → 跟进记录 → 下次跟进 → AI 销售打法 → 漏跟提醒 → 主管处理</p>
      </div>
    </section>

    <section className="panel guide-section">
      <div className="panel-head"><div><h3>一、业务员每日流程</h3><p>每天照这个顺序处理，客户不容易丢。</p></div></div>
      <div className="guide-step-grid">
        {dailySteps.map((step) => <Link className="guide-step-card" href={step.href} key={step.title}>
          <strong>{step.title}</strong><p>{step.text}</p><span>进入处理 <Icon name="chevron" size={13}/></span>
        </Link>)}
      </div>
    </section>

    <div className="guide-grid">
      <section className="panel guide-section">
        <div className="panel-head"><div><h3>二、新数据漏跟规则</h3><p>第一天看打够没有，第二/三天看早晚有没有跟。</p></div></div>
        <div className="guide-list">{leakRules.map((rule) => <article key={rule}><Icon name="clock" size={15}/><p>{rule}</p></article>)}</div>
        <Link className="guide-link" href="/leak-follow-stats">查看漏跟统计 <Icon name="chevron" size={13}/></Link>
      </section>

      <section className="panel guide-section">
        <div className="panel-head"><div><h3>三、什么算跟进出来</h3><p>不是所有备注都算有效，简单写“已跟进”不算。</p></div></div>
        <div className="guide-tag-list">{effectiveResults.map((item) => <span key={item}>{item}</span>)}</div>
      </section>
    </div>

    <div className="guide-grid">
      <section className="panel guide-section">
        <div className="panel-head"><div><h3>四、权限和上下级</h3><p>主管数据范围按直属下属计算。</p></div></div>
        <div className="guide-list compact-guide-list">{managerRules.map((rule) => <article key={rule}><Icon name="users" size={15}/><p>{rule}</p></article>)}</div>
        <Link className="guide-link" href="/employees">查看组织架构 <Icon name="chevron" size={13}/></Link>
      </section>

      <section className="panel guide-section">
        <div className="panel-head"><div><h3>五、AI 销售助理使用方式</h3><p>AI 是给销售作战打法，不是替代真实判断。</p></div></div>
        <div className="guide-list compact-guide-list">{aiRules.map((rule) => <article key={rule}><Icon name="chart" size={15}/><p>{rule}</p></article>)}</div>
      </section>
    </div>

    <section className="panel guide-section">
      <div className="panel-head"><div><h3>六、主管重点看什么</h3><p>参考传统金融 CRM 的管理视角，主管要盯执行，不只看客户数量。</p></div></div>
      <div className="guide-manager-grid">
        {[
          ["新数据是否打够", "看漏跟统计第一天 8 遍、第二/三天早晚跟进。", "/leak-follow-stats"],
          ["业务员有没有跟出客户", "看有效跟出率、已加微信、已约面谈、已提供资料。", "/sales-analysis"],
          ["客户是否该换人", "第 4 天仍未跟出、长期未跟进、负责人停用时，进入再分配处理。", "/reassign-customers"],
          ["飞书提醒是否打开", "跟进提醒和漏跟统计可手动推送到飞书群。", "/reminder-settings"],
        ].map(([title, text, href]) => <Link className="guide-manager-card" href={href} key={title}>
          <strong>{title}</strong><p>{text}</p><span>去查看</span>
        </Link>)}
      </div>
    </section>
  </>;
}
