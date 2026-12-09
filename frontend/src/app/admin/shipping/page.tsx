"use client";

import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useData } from "@/lib/useData";
import { useAction } from "@/lib/useAction";
import { formatNumber, parseNumber } from "@/lib/format";
import { Modal } from "@/components/admin/Modal";
import CityPicker, { type City } from "@/components/admin/CityPicker";
import {
  Badge, Card, ErrorBox, Loading, PageTitle,
  btnDanger, btnGhost, btnPrimary, btnSecondary, inputCls, labelCls, tableCls, tdCls, thCls,
} from "@/components/admin/ui";

type CollectionType = "pick_up" | "courier_drop_off" | "postex_drop_off";

interface ServiceRef { courier_code: string; service_type: string; label?: string | null }
interface Settings {
  is_enabled: boolean;
  origin_city_id: number;
  origin_city_name: string;
  collection_type: CollectionType;
  default_weight_grams: number;
  default_preset_id: string | null;
  fallback_fee: number | null;
  include_pickup_in_price: boolean;
  enabled_services: ServiceRef[];
}
interface Preset {
  id: string;
  name: string;
  length: number;
  width: number;
  height: number;
  box_type_id: number;
  packaging_weight_grams: number;
  is_active: boolean;
  sort_order: number;
}
interface PostexBox { id: number; box_type_name: string; length: number; width: number; height: number }
interface Option { id: string; name: string; price: number; eta: string | null; is_fallback: boolean }
interface QuoteResult { options: Option[]; package: { weight_grams: number; length: number; width: number; height: number; preset_name?: string } }

const COLLECTION_LABELS: Record<CollectionType, string> = {
  pick_up: "درخواست جمع‌آوری از محل من (هزینه جداگانه دارد)",
  courier_drop_off: "تحویل حضوری به شرکت پستی",
  postex_drop_off: "تحویل حضوری به پستکس",
};

const svcKey = (s: ServiceRef) => `${s.courier_code}:${s.service_type}`;

interface PresetForm {
  name: string; length: string; width: string; height: string;
  box_type_id: string; packaging_weight_grams: string; is_active: boolean;
}
const emptyPreset: PresetForm = {
  name: "", length: "", width: "", height: "", box_type_id: "", packaging_weight_grams: "0", is_active: true,
};

export default function AdminShippingPage() {
  const settingsQ = useData<Settings>(() => api<Settings>("/admin/shipping/settings"));
  const presetsQ = useData<Preset[]>(() => api<Preset[]>("/admin/shipping/presets"));
  const servicesQ = useData<ServiceRef[]>(() => api<ServiceRef[]>("/admin/shipping/services"));
  const boxesQ = useData<PostexBox[]>(() => api<PostexBox[]>("/admin/shipping/boxes"));
  const saveAction = useAction();
  const presetAction = useAction();
  const testAction = useAction();

  // ---- تنظیمات ----
  const [form, setForm] = useState<Settings | null>(null);
  const [weightText, setWeightText] = useState("");
  const [feeText, setFeeText] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const s = settingsQ.data;
    if (!s) return;
    setForm(s);
    setWeightText(String(s.default_weight_grams));
    setFeeText(s.fallback_fee === null ? "" : String(s.fallback_fee));
  }, [settingsQ.data]);

  const toggleService = (svc: ServiceRef) => {
    setForm((f) => {
      if (!f) return f;
      const exists = f.enabled_services.some((x) => svcKey(x) === svcKey(svc));
      return {
        ...f,
        enabled_services: exists
          ? f.enabled_services.filter((x) => svcKey(x) !== svcKey(svc))
          : [...f.enabled_services, { courier_code: svc.courier_code, service_type: svc.service_type, label: svc.label }],
      };
    });
  };

  const saveSettings = async () => {
    if (!form) return;
    const weight = parseNumber(weightText);
    if (weight === null || !Number.isInteger(weight) || weight < 1 || weight > 100000) {
      return setFormError("وزن پیش‌فرض باید عدد صحیح بین ۱ تا ۱۰۰٬۰۰۰ گرم باشد");
    }
    const feeRaw = feeText.trim();
    const fee = feeRaw === "" ? null : parseNumber(feeRaw);
    if (feeRaw !== "" && (fee === null || !Number.isInteger(fee) || fee < 0)) {
      return setFormError("هزینه جایگزین نامعتبر است");
    }
    if (form.enabled_services.length === 0 && fee === null) {
      return setFormError("حداقل یک سرویس را فعال کنید یا هزینه جایگزین بگذارید");
    }
    setFormError(null);
    const ok = await saveAction.run(
      () =>
        api("/admin/shipping/settings", {
          method: "PUT",
          body: {
            is_enabled: form.is_enabled,
            origin_city_id: form.origin_city_id,
            origin_city_name: form.origin_city_name,
            collection_type: form.collection_type,
            default_weight_grams: weight,
            default_preset_id: form.default_preset_id,
            clear_default_preset: form.default_preset_id === null,
            fallback_fee: fee,
            clear_fallback_fee: fee === null,
            include_pickup_in_price: form.include_pickup_in_price,
            enabled_services: form.enabled_services.map((s) => ({
              courier_code: s.courier_code, service_type: s.service_type, label: s.label ?? null,
            })),
          },
        }),
      "تنظیمات ذخیره شد"
    );
    if (ok) settingsQ.reload();
  };

  // ---- سایزهای بسته ----
  const [editing, setEditing] = useState<Preset | "new" | null>(null);
  const [pform, setPform] = useState<PresetForm>(emptyPreset);
  const [pError, setPError] = useState<string | null>(null);

  const openPreset = (p: Preset | "new") => {
    setPError(null);
    setEditing(p);
    setPform(
      p === "new"
        ? emptyPreset
        : {
            name: p.name, length: String(p.length), width: String(p.width), height: String(p.height),
            box_type_id: String(p.box_type_id), packaging_weight_grams: String(p.packaging_weight_grams),
            is_active: p.is_active,
          }
    );
  };

  const fillFromBox = (id: string) => {
    const box = (boxesQ.data ?? []).find((b) => String(b.id) === id);
    setPform((f) => ({
      ...f,
      box_type_id: id,
      ...(box && box.length > 0
        ? { length: String(box.length), width: String(box.width), height: String(box.height), name: f.name || box.box_type_name }
        : {}),
    }));
  };

  const savePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    const dims = [pform.length, pform.width, pform.height].map((v) => parseNumber(v));
    const box = parseNumber(pform.box_type_id);
    const pack = parseNumber(pform.packaging_weight_grams);
    if (!pform.name.trim()) return setPError("نام اندازه را بنویسید");
    if (dims.some((d) => d === null || !Number.isInteger(d) || d < 1 || d > 200)) {
      return setPError("طول، عرض و ارتفاع باید عدد صحیح بین ۱ تا ۲۰۰ سانتی‌متر باشند");
    }
    if (box === null || box < 1) return setPError("نوع جعبه پستکس را انتخاب کنید");
    if (pack === null || pack < 0 || !Number.isInteger(pack)) return setPError("وزن بسته‌بندی نامعتبر است");
    setPError(null);
    const body = {
      name: pform.name.trim(), length: dims[0], width: dims[1], height: dims[2],
      box_type_id: box, packaging_weight_grams: pack, is_active: pform.is_active,
    };
    const ok = await presetAction.run(() =>
      editing === "new"
        ? api("/admin/shipping/presets", { method: "POST", body })
        : api(`/admin/shipping/presets/${(editing as Preset).id}`, { method: "PUT", body })
    );
    if (ok) {
      setEditing(null);
      presetsQ.reload();
    }
  };

  const removePreset = async (p: Preset) => {
    if (!window.confirm(`اندازه «${p.name}» حذف شود؟`)) return;
    const ok = await presetAction.run(() => api(`/admin/shipping/presets/${p.id}`, { method: "DELETE" }));
    if (ok) {
      presetsQ.reload();
      settingsQ.reload();
    }
  };

  // ---- تست قیمت ----
  const [testCity, setTestCity] = useState<City | null>(null);
  const [testWeight, setTestWeight] = useState("500");
  const [testPreset, setTestPreset] = useState("");
  const [testValue, setTestValue] = useState("1000000");
  const [testResult, setTestResult] = useState<QuoteResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const runTest = async () => {
    if (!testCity) return setTestError("شهر مقصد را انتخاب کنید");
    const w = parseNumber(testWeight);
    if (w === null || !Number.isInteger(w) || w < 1) return setTestError("وزن نامعتبر است");
    const v = parseNumber(testValue);
    setTestError(null);
    setTestResult(null);
    await testAction.run(async () => {
      const res = await api<QuoteResult>("/admin/shipping/test-quote", {
        method: "POST",
        body: {
          to_city_id: testCity.city_id,
          weight_grams: w,
          preset_id: testPreset || null,
          value_toman: v ?? undefined,
        },
      });
      setTestResult(res);
    });
  };

  const presets = presetsQ.data ?? [];
  const services = servicesQ.data ?? [];

  if (settingsQ.loading || !form) {
    return (
      <div>
        <PageTitle title="تنظیمات ارسال" />
        <ErrorBox message={settingsQ.error} />
        {!settingsQ.error && <Loading />}
      </div>
    );
  }

  return (
    <div>
      <PageTitle title="تنظیمات ارسال" subtitle="هزینه ارسال از پستکس محاسبه می‌شود؛ قیمت‌ها به تومان‌اند" />

      <div className="space-y-6">
        <Card
          title="تنظیمات کلی"
          action={<button className={btnPrimary} disabled={saveAction.busy} onClick={() => void saveSettings()}>
            {saveAction.busy ? "در حال ذخیره..." : "ذخیره تنظیمات"}
          </button>}
        >
          <ErrorBox message={formError ?? saveAction.error} />
          {saveAction.ok && <p className="mb-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{saveAction.ok}</p>}

          <div className="grid gap-4 md:grid-cols-2">
            <label className="flex items-center gap-2 text-sm md:col-span-2">
              <input type="checkbox" checked={form.is_enabled}
                onChange={(e) => setForm({ ...form, is_enabled: e.target.checked })} />
              محاسبه و دریافت هزینه ارسال فعال باشد
            </label>

            <div>
              <label className={labelCls}>شهر مبدأ</label>
              <p className="mb-2 text-sm">
                <Badge variant="primary">{form.origin_city_name}</Badge>
                <span className="mr-2 text-xs text-brand-bronze">کد پستکس: {form.origin_city_id}</span>
              </p>
              <CityPicker direction="from" placeholder="برای تغییر مبدأ جستجو کنید"
                onPick={(c) => setForm({ ...form, origin_city_id: c.city_id, origin_city_name: c.city_name })} />
            </div>

            <div>
              <label className={labelCls}>نحوه تحویل بسته به پستکس</label>
              <select className={inputCls} value={form.collection_type}
                onChange={(e) => setForm({ ...form, collection_type: e.target.value as CollectionType })}>
                {(Object.keys(COLLECTION_LABELS) as CollectionType[]).map((k) => (
                  <option key={k} value={k}>{COLLECTION_LABELS[k]}</option>
                ))}
              </select>
              <label className="mt-3 flex items-center gap-2 text-xs">
                <input type="checkbox" checked={form.include_pickup_in_price}
                  onChange={(e) => setForm({ ...form, include_pickup_in_price: e.target.checked })} />
                هزینه جمع‌آوری هم به مشتری اضافه شود (پیش‌فرض: خیر، هزینه‌ی فروشنده است)
              </label>
            </div>

            <div>
              <label className={labelCls}>وزن پیش‌فرض هر محصول (گرم)</label>
              <input className={inputCls} inputMode="numeric" value={weightText} onChange={(e) => setWeightText(e.target.value)} />
              <p className="mt-1 text-xs text-brand-bronze">برای محصولی که وزن ندارد استفاده می‌شود</p>
            </div>

            <div>
              <label className={labelCls}>سایز پیش‌فرض بسته</label>
              <select className={inputCls} value={form.default_preset_id ?? ""}
                onChange={(e) => setForm({ ...form, default_preset_id: e.target.value || null })}>
                <option value="">— اولین سایز فعال —</option>
                {presets.filter((p) => p.is_active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>

            <div>
              <label className={labelCls}>هزینه ارسال جایگزین (تومان)</label>
              <input className={inputCls} inputMode="numeric" value={feeText} placeholder="خالی = بدون جایگزین"
                onChange={(e) => setFeeText(e.target.value)} />
              <p className="mt-1 text-xs text-brand-bronze">اگر پستکس جواب ندهد این مبلغ نمایش داده می‌شود؛ خالی باشد سفارش ثبت نمی‌شود</p>
            </div>
          </div>

          <div className="mt-6">
            <h3 className="mb-2 text-sm font-semibold text-brand-deep">سرویس‌هایی که مشتری می‌بیند</h3>
            {servicesQ.loading && <Loading text="دریافت سرویس‌ها از پستکس..." />}
            <ErrorBox message={servicesQ.error} />
            <div className="grid gap-2 sm:grid-cols-2">
              {services.map((svc) => (
                <label key={svcKey(svc)} className="flex items-center gap-2 rounded-lg border border-brand-sand/70 px-3 py-2 text-sm">
                  <input type="checkbox"
                    checked={form.enabled_services.some((x) => svcKey(x) === svcKey(svc))}
                    onChange={() => toggleService(svc)} />
                  <span>{svc.label}</span>
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-brand-bronze">
              همه‌ی سرویس‌ها برای همه‌ی مسیرها پاسخ نمی‌دهند؛ سرویسی که مسیر را پوشش ندهد به مشتری نشان داده نمی‌شود. هر سرویس فعال یک درخواست به پستکس می‌زند، پس فقط موارد لازم را فعال کنید.
            </p>
          </div>
        </Card>

        <Card title="سایزهای پرتکرار بسته" action={<button className={btnPrimary} onClick={() => openPreset("new")}>+ افزودن سایز</button>}>
          <ErrorBox message={presetsQ.error ?? presetAction.error} />
          {presetsQ.loading ? <Loading /> : (
            <div className="overflow-x-auto">
              <table className={tableCls}>
                <thead><tr>
                  <th className={thCls}>نام</th><th className={thCls}>ابعاد (سانتی‌متر)</th>
                  <th className={thCls}>وزن بسته‌بندی</th><th className={thCls}>وضعیت</th><th className={thCls}></th>
                </tr></thead>
                <tbody>
                  {presets.map((p) => (
                    <tr key={p.id}>
                      <td className={tdCls}>{p.name}{form.default_preset_id === p.id && <Badge variant="success">پیش‌فرض</Badge>}</td>
                      <td className={tdCls}>{formatNumber(p.length)} × {formatNumber(p.width)} × {formatNumber(p.height)}</td>
                      <td className={tdCls}>{formatNumber(p.packaging_weight_grams)} گرم</td>
                      <td className={tdCls}>{p.is_active ? <Badge variant="success">فعال</Badge> : <Badge variant="neutral">غیرفعال</Badge>}</td>
                      <td className={tdCls}>
                        <div className="flex gap-2">
                          <button className={btnGhost} onClick={() => openPreset(p)}>ویرایش</button>
                          <button className={btnDanger} onClick={() => void removePreset(p)}>حذف</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {presets.length === 0 && <tr><td className={tdCls} colSpan={5}>سایزی تعریف نشده است</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="تست قیمت ارسال (برای هر وزن و سایز دلخواه)">
          <ErrorBox message={testError ?? testAction.error} />
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className={labelCls}>شهر مقصد</label>
              {testCity && <p className="mb-2 text-sm"><Badge variant="primary">{testCity.full_name}</Badge></p>}
              <CityPicker direction="to" onPick={setTestCity} />
            </div>
            <div className="grid gap-4 sm:grid-cols-3 md:grid-cols-1 lg:grid-cols-3">
              <div>
                <label className={labelCls}>وزن (گرم)</label>
                <input className={inputCls} inputMode="numeric" value={testWeight} onChange={(e) => setTestWeight(e.target.value)} />
              </div>
              <div>
                <label className={labelCls}>سایز بسته</label>
                <select className={inputCls} value={testPreset} onChange={(e) => setTestPreset(e.target.value)}>
                  <option value="">پیش‌فرض</option>
                  {presets.filter((p) => p.is_active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>ارزش کالا (تومان)</label>
                <input className={inputCls} inputMode="numeric" value={testValue} onChange={(e) => setTestValue(e.target.value)} />
              </div>
            </div>
          </div>
          <div className="mt-4">
            <button className={btnSecondary} disabled={testAction.busy} onClick={() => void runTest()}>
              {testAction.busy ? "در حال دریافت قیمت..." : "دریافت قیمت"}
            </button>
          </div>
          {testResult && (
            <div className="mt-4 overflow-x-auto">
              <table className={tableCls}>
                <thead><tr><th className={thCls}>سرویس</th><th className={thCls}>هزینه (تومان)</th><th className={thCls}>زمان تقریبی</th></tr></thead>
                <tbody>
                  {testResult.options.map((o) => (
                    <tr key={o.id}><td className={tdCls}>{o.name}</td><td className={tdCls}>{formatNumber(o.price)}</td><td className={tdCls}>{o.eta ?? "—"}</td></tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-brand-bronze">
                بسته: {formatNumber(testResult.package.weight_grams)} گرم، {formatNumber(testResult.package.length)} × {formatNumber(testResult.package.width)} × {formatNumber(testResult.package.height)}
              </p>
            </div>
          )}
        </Card>
      </div>

      <Modal open={editing !== null} title={editing === "new" ? "افزودن سایز بسته" : "ویرایش سایز بسته"} onClose={() => setEditing(null)}>
        <form onSubmit={savePreset} className="space-y-4">
          <ErrorBox message={pError} />
          <div>
            <label className={labelCls}>نوع جعبه پستکس</label>
            <select className={inputCls} value={pform.box_type_id} onChange={(e) => fillFromBox(e.target.value)}>
              <option value="">— انتخاب کنید —</option>
              {(boxesQ.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.box_type_name}</option>)}
            </select>
            <p className="mt-1 text-xs text-brand-bronze">با انتخاب جعبه، ابعاد خودکار پر می‌شود و می‌توانید دقیق‌ترش کنید</p>
          </div>
          <div>
            <label className={labelCls}>نام</label>
            <input className={inputCls} value={pform.name} onChange={(e) => setPform({ ...pform, name: e.target.value })} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            {(["length", "width", "height"] as const).map((k) => (
              <div key={k}>
                <label className={labelCls}>{k === "length" ? "طول" : k === "width" ? "عرض" : "ارتفاع"}</label>
                <input className={inputCls} inputMode="numeric" value={pform[k]} onChange={(e) => setPform({ ...pform, [k]: e.target.value })} />
              </div>
            ))}
          </div>
          <div>
            <label className={labelCls}>وزن بسته‌بندی خالی (گرم)</label>
            <input className={inputCls} inputMode="numeric" value={pform.packaging_weight_grams}
              onChange={(e) => setPform({ ...pform, packaging_weight_grams: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={pform.is_active} onChange={(e) => setPform({ ...pform, is_active: e.target.checked })} />
            فعال
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className={btnSecondary} onClick={() => setEditing(null)}>انصراف</button>
            <button className={btnPrimary} disabled={presetAction.busy}>{presetAction.busy ? "..." : "ذخیره"}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
