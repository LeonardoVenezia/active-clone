import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCoupon } from "../../plugins/tiendanube/api";

test("un cupon de porcentaje arma codigo, tipo y valor", () => {
  const built = buildCoupon({
    code: "VERANO10",
    type: "percentage",
    value: "10",
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    maxUses: "100",
    minPrice: "5000",
  });
  assert.ok("body" in built);
  assert.equal(built.body.code, "VERANO10");
  assert.equal(built.body.type, "percentage");
  assert.equal(built.body.value, "10");
  assert.equal(built.body.start_date, "2026-12-01");
  assert.equal(built.body.max_uses, 100);
  assert.equal(built.body.min_price, "5000");
});

test("envio gratis no lleva valor y si lleva incluir envio", () => {
  const built = buildCoupon({ code: "ENVIO", type: "shipping", includesShipping: "true" });
  assert.ok("body" in built);
  assert.equal(built.body.value, undefined);
  assert.equal(built.body.includes_shipping, true);
  const withValue = buildCoupon({ code: "ENVIO", type: "shipping", value: "10" });
  assert.match((withValue as { error: string }).error, /no lleva valor/u);
});

test("los datos invalidos se rechazan con un mensaje util", () => {
  assert.match((buildCoupon({ type: "percentage", value: "10" }) as { error: string }).error, /codigo/u);
  assert.match((buildCoupon({ code: "X", type: "otro", value: "10" }) as { error: string }).error, /percentage/u);
  assert.match((buildCoupon({ code: "X", type: "percentage", value: "0" }) as { error: string }).error, /mayor a 0/u);
  assert.match((buildCoupon({ code: "X", type: "percentage", value: "150" }) as { error: string }).error, /mayor a 100/u);
  assert.match((buildCoupon({ code: "X", type: "absolute", value: "10", startDate: "01/12/2026" }) as { error: string }).error, /yyyy-MM-dd/u);
});
