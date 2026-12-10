import { describe, expect, it } from "vitest";
import { formFields } from "@/lib/validation/form-data";

describe("formFields", () => {
  it("keeps form fields and drops React's $ACTION_ fields", () => {
    const data = new FormData();
    data.set("email", "john@x.com");
    data.set("$ACTION_REF_1", "");
    data.set("$ACTION_1:0", "{}");
    data.set("$ACTION_KEY", "k");
    expect(formFields(data)).toEqual({ email: "john@x.com" });
  });

  it("keeps unknown fields so a strict schema can reject them", () => {
    const data = new FormData();
    data.set("role", "ADMIN");
    expect(formFields(data)).toEqual({ role: "ADMIN" });
  });

  it("turns file uploads into an empty string", () => {
    const data = new FormData();
    data.set("avatar", new Blob(["x"]), "a.png");
    expect(formFields(data)).toEqual({ avatar: "" });
  });
});
