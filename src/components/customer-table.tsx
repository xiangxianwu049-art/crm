import { Icon } from "./icon";
import { Customer } from "@/lib/crm-data";

type CustomerTableProps = {
  rows?: Customer[];
  onEdit?: (customer: Customer) => void;
  onDelete?: (customer: Customer) => void;
  onView?: (customer: Customer) => void;
  onImportant?: (customer: Customer) => void;
  onAbandon?: (customer: Customer) => void;
  onAssign?: (customer: Customer) => void;
  onReassign?: (customer: Customer) => void;
  onApplication?: (customer: Customer) => void;
  showCallAction?: boolean;
  selectedIds?: string[];
  onSelectionChange?: (ids: string[]) => void;
};

function formatFollowTime(value?: string) {
  if (!value) return "暂无跟进";
  return new Date(value).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function stageTone(stage: string) {
  if (["放款成功", "贷后维护"].includes(stage)) return "success";
  if (["审批中", "已批复"].includes(stage)) return "warning";
  if (["资料收集", "资质初审", "方案匹配", "银行进件"].includes(stage)) return "progress";
  return "new";
}

function followLabel(customer: Customer) {
  if (customer.isUnfollowedByCurrentOwner) return "接手后未跟进";
  if (customer.days >= 1) return `${customer.days}天未跟进`;
  if ((customer.followCount || 0) > 0) return "今日已跟进";
  return "待跟进";
}

export function CustomerTable({
  rows = [], onEdit, onDelete, onView, onImportant, onAbandon, onAssign,
  onReassign, onApplication, showCallAction, selectedIds, onSelectionChange,
}: CustomerTableProps) {
  const selectable = Boolean(selectedIds && onSelectionChange);
  const allSelected = Boolean(rows.length && rows.every((row) => selectedIds?.includes(row.id)));
  const hasMoreActions = Boolean(onEdit || onDelete || onImportant || onAbandon || onAssign || onReassign || onApplication || showCallAction);

  return <div className="table-wrap customer-final-table"><table><thead><tr>
    {selectable && <th className="select-cell"><input aria-label="当前页全选" type="checkbox" checked={allSelected} onChange={(event) => onSelectionChange?.(event.target.checked ? [...new Set([...(selectedIds || []), ...rows.map((row) => row.id)])] : (selectedIds || []).filter((id) => !rows.some((row) => row.id === id)))}/></th>}
    <th>客户姓名</th><th>手机号</th><th>产品 / 金额</th><th>状态</th><th>负责人</th><th>来源渠道</th><th>最近跟进时间</th><th>跟进情况</th><th>操作</th>
  </tr></thead><tbody>
    {rows.map((customer) => {
      const unfollowed = Boolean(customer.isUnfollowedByCurrentOwner);
      const overdue = !unfollowed && customer.days >= 3;
      return <tr className={unfollowed ? "owner-unfollowed-row" : overdue ? customer.pool === "important" ? "red-reminder-row" : "yellow-reminder-row" : ""} key={customer.id}>
        {selectable && <td className="select-cell"><input aria-label={`选择${customer.name}`} type="checkbox" checked={selectedIds?.includes(customer.id) || false} onChange={(event) => onSelectionChange?.(event.target.checked ? [...(selectedIds || []), customer.id] : (selectedIds || []).filter((id) => id !== customer.id))}/></td>}
        <td className="customer-name-cell"><strong className={unfollowed ? "owner-unfollowed-name" : ""}>{customer.pool === "important" && <span className="important-star">★</span>}{customer.name || "未填写"}</strong></td>
        <td className="customer-phone-cell">{customer.phone || "未填写"}</td>
        <td className="product-amount-cell"><strong>{customer.product || "未填写产品"}</strong><span>{customer.value || "¥0"}</span></td>
        <td><span className={`customer-stage-badge ${stageTone(customer.stage)}`}>{customer.stage || "新线索"}</span></td>
        <td className="customer-owner-cell">{customer.owner || "未分配"}</td>
        <td>{customer.source || "未填写"}</td>
        <td className={`recent-follow-cell ${unfollowed || overdue ? "is-overdue" : ""}`}>{formatFollowTime(customer.lastFollowAt)}</td>
        <td><span className={`follow-situation-badge ${unfollowed || overdue ? "danger" : customer.days === 0 && (customer.followCount || 0) > 0 ? "success" : "pending"}`}>{followLabel(customer)}</span>{!unfollowed && (customer.followCount || 0) > 0 && <small className="follow-count-summary">累计跟进 {customer.followCount} 次</small>}</td>
        <td><div className="row-actions final-row-actions">
          {onView && <><button onClick={() => onView(customer)}>查看</button><button onClick={() => onView(customer)}>跟进</button></>}
          {hasMoreActions && <details className="row-more-menu"><summary>更多</summary><div>
            {showCallAction && customer.phone && <a href={`tel:${customer.phone.replace(/\s+/g, "")}`}>拨号</a>}
            {onApplication && <button onClick={() => onApplication(customer)}>进件</button>}
            {onEdit && <button onClick={() => onEdit(customer)}>编辑</button>}
            {onImportant && <button onClick={() => onImportant(customer)}>{customer.pool === "important" ? "取消重要" : "设为重要"}</button>}
            {onAbandon && <button onClick={() => onAbandon(customer)}>转公海</button>}
            {onReassign && <button onClick={() => onReassign(customer)}>转再分配</button>}
            {onAssign && <button onClick={() => onAssign(customer)}>分配</button>}
            {onDelete && <button className="danger" onClick={() => onDelete(customer)}>删除</button>}
          </div></details>}
          {!onView && !hasMoreActions && <button className="row-button"><Icon name="chevron" size={16}/></button>}
        </div></td>
      </tr>;
    })}
  </tbody></table></div>;
}
