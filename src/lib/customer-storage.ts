"use client";

import { useEffect, useState } from "react";
import { Customer } from "./crm-data";
import { useAuth } from "./auth";
import {
  deleteCustomer as deleteCustomerRecord,
  fetchCustomers,
  insertCustomer,
  updateCustomer as updateCustomerRecord,
} from "./supabase/crm-repository";
import { isSupabaseConfigured, reportSupabaseError } from "./supabase/client";

const updateEvent = "crm-customers-updated";

export function normalizeCustomers(value: unknown): Customer[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const customer = item as Partial<Customer>;
    return {
      id: customer.id || crypto.randomUUID(),
      name: customer.name || "未命名客户",
      company: customer.company || "个人客户",
      phone: customer.phone || "未填写",
      product: customer.product || "个人信用贷",
      value: customer.value || "¥ 0",
      requestedAmount: customer.requestedAmount,
      stage: customer.stage || "新线索",
      owner: customer.owner || "未分配",
      ownerId: customer.ownerId,
      teamName: customer.teamName,
      days: Number(customer.days || 0),
      level: customer.level || "B",
      pool: customer.pool || "publicPool",
      reassignReason: customer.reassignReason,
      createdBy: customer.createdBy,
      nextFollowAt: customer.nextFollowAt,
      source: customer.source,
      createdAt: customer.createdAt,
      lastFollowAt: customer.lastFollowAt,
      lastFollowSummary: customer.lastFollowSummary,
      leadFollowStatus: customer.leadFollowStatus,
      lostDays: Number(customer.lostDays || customer.days || 0),
      wechat: customer.wechat,
      occupation: customer.occupation,
      providentFund: customer.providentFund,
      monthlyIncome: customer.monthlyIncome,
      totalDebt: customer.totalDebt,
      onlineLoan: customer.onlineLoan,
      creditCardDebt: customer.creditCardDebt,
      inquiryCount: Number(customer.inquiryCount || 0),
      tags: customer.tags || [],
    };
  });
}

export function useCustomers() {
  const { user } = useAuth();
  const [allCustomers, setAllCustomers] = useState<Customer[]>([]);
  useEffect(() => {
    const load = async () => {
      if (!isSupabaseConfigured()) return;
      const remote = await fetchCustomers();
      const restored = normalizeCustomers(remote);
      queueMicrotask(() => setAllCustomers(restored));
    };
    void load().catch((error) => reportSupabaseError("读取客户列表失败", error));
    const refresh = () => void load().catch((error) => reportSupabaseError("刷新客户列表失败", error));
    window.addEventListener(updateEvent, refresh);
    return () => window.removeEventListener(updateEvent, refresh);
  }, []);

  const customers = user?.role === "销售员"
    ? allCustomers.filter((item) => item.owner === user.username || item.owner === user.name)
    : allCustomers;
  async function createCustomer(customer: Customer) {
    const saved = await insertCustomer(customer);
    setAllCustomers((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
    window.dispatchEvent(new Event(updateEvent));
    return saved;
  }

  async function updateCustomer(customer: Customer) {
    const saved = await updateCustomerRecord(customer);
    setAllCustomers((current) => current.map((item) => item.id === saved.id ? saved : item));
    window.dispatchEvent(new Event(updateEvent));
    return saved;
  }

  async function deleteCustomer(customerId: string) {
    await deleteCustomerRecord(customerId);
    setAllCustomers((current) => current.filter((item) => item.id !== customerId));
    window.dispatchEvent(new Event(updateEvent));
  }

  async function saveCustomers(next: Customer[]) {
    const nextById = new Map(next.map((item) => [item.id, item]));
    const merged = user?.role === "销售员"
      ? [
          ...allCustomers.map((item) => [user.username, user.name].includes(item.owner) || (item.pool === "openSea" && [user.username, user.name].includes(nextById.get(item.id)?.owner || "")) ? nextById.get(item.id) || item : item),
          ...next.filter((item) => !allCustomers.some((current) => current.id === item.id) && [user.username, user.name].includes(item.owner)),
        ]
      : next;
    const flowed = merged;
    const previous = new Map(allCustomers.map((customer) => [customer.id, JSON.stringify(customer)]));
    const changed = flowed.filter((customer) => previous.get(customer.id) !== JSON.stringify(customer));
    setAllCustomers(flowed);
    try {
      if (changed.length) {
        const saved = await Promise.all(changed.map(updateCustomerRecord));
        const savedById = new Map(saved.map((customer) => [customer.id, customer]));
        setAllCustomers((current) => current.map((customer) => savedById.get(customer.id) || customer));
      }
      window.dispatchEvent(new Event(updateEvent));
    } catch (error) {
      setAllCustomers(allCustomers);
      throw error;
    }
  }
  return { customers, allCustomers, createCustomer, updateCustomer, deleteCustomer, saveCustomers };
}
