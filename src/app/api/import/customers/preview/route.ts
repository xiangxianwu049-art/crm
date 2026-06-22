import { getCrmSessionUser } from "@/lib/crm-session";
import { assertImportPermission, buildImportPreview, parseImportFile, suggestImportMapping } from "@/lib/customer-import-server";
import type { ImportMapping } from "@/lib/customer-import-types";

export async function POST(request: Request) {
  try {
    const user = await getCrmSessionUser();
    assertImportPermission(user);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ message: "请选择导入文件" }, { status: 400 });
    const { headers, rows } = await parseImportFile(file);
    const mappingValue = form.get("mapping");
    const mapping = typeof mappingValue === "string" && mappingValue
      ? JSON.parse(mappingValue) as ImportMapping
      : suggestImportMapping(headers);
    if (!mapping.phone) return Response.json({ message: "请映射手机号字段后再检查数据" }, { status: 400 });
    return Response.json(await buildImportPreview(user, file.name, headers, rows, mapping));
  } catch (error) {
    const message = error instanceof Error ? error.message : "解析导入文件失败";
    return Response.json({ message }, { status: message === "无权导入客户" ? 403 : 400 });
  }
}
