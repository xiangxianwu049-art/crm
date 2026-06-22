"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { useAuth } from "@/lib/auth";
import { fetchAllFollowRecords } from "@/lib/supabase/crm-repository";
import { isSupabaseConfigured, reportSupabaseError } from "@/lib/supabase/client";

type FollowRow = Awaited<ReturnType<typeof fetchAllFollowRecords>>[number];

export default function FollowUpsPage() {
  const { user } = useAuth();
  const [allRows, setAllRows] = useState<FollowRow[]>([]);
  useEffect(() => {
    if (isSupabaseConfigured()) void fetchAllFollowRecords().then(setAllRows).catch((error) => reportSupabaseError("读取跟进记录页面失败", error));
  }, []);
  const rows = user?.role === "销售员" ? allRows.filter((item)=>item.owner===user.name) : allRows;
  return <>
    <div className="page-heading"><div><span className="eyebrow">信贷销售过程</span><h2>跟进记录</h2><p>记录每一次客户沟通，持续推进信贷申请进度。</p></div>{user?.permissions.includes("followup.create")&&<Link className="primary" href="/my-customers"><Icon name="plus" size={17} />新增跟进</Link>}</div>
    <div className="dashboard-grid follow-layout"><section className="panel"><div className="panel-head"><div><h3>最近跟进动态</h3><p>共 {rows.length} 条记录</p></div></div><div className="timeline">{rows.map((item,index)=><article className="timeline-item" key={item.id}><div className={`mini-avatar color-${index}`}>{item.customer[0]}</div><div className="timeline-body"><div><strong>{item.customer}</strong><span>{item.company}</span><em>{item.method}</em><time>{item.date}</time></div><p>{item.content}</p><small><Icon name="clock" size={13} />下次跟进：{item.next} · 负责人：{item.owner}</small></div></article>)}</div></section><aside className="panel summary-panel"><h3>本周跟进效率</h3><div className="big-stat">{rows.length}<small>条</small></div><p>Supabase 实时跟进记录</p>{[["全部跟进",rows.length],["今日跟进",rows.filter((item)=>item.date.includes(new Date().toLocaleDateString("zh-CN"))).length],["已设下次跟进",rows.filter((item)=>item.next!=="待设置").length]].map(([name,count])=><div className="summary-row" key={name}><span>{name}</span><strong>{count} 次</strong></div>)}</aside></div>
  </>;
}
