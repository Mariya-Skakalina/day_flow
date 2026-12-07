import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Appearance, AppearanceProvider, CompletionMark, SettingsModal } from "./CompletionStyle";

const {apiMock}=vi.hoisted(()=>({apiMock:vi.fn()}));
vi.mock("@/lib/api",()=>({api:apiMock,errorMessage:()=>"Ошибка сохранения"}));

const appearance:Appearance={completion_marker_style:"square",resolved_marker_style:"square",resolved_marker_color:"#789652",local_date:"2026-11-25"};

describe("CompletionStyle",()=>{
  beforeEach(()=>apiMock.mockReset());
  afterEach(cleanup);

  it("рисует контурное и заполненное состояния SVG",()=>{
    const {rerender}=render(<AppearanceProvider appearance={appearance}><CompletionMark/></AppearanceProvider>);
    expect(document.querySelector("svg.completion-mark rect")?.getAttribute("fill")).toBe("transparent");
    rerender(<AppearanceProvider appearance={appearance}><CompletionMark checked/></AppearanceProvider>);
    expect(document.querySelector("svg.completion-mark rect")?.getAttribute("fill")).toBe("#789652");
    expect(document.querySelectorAll("svg.completion-mark path").length).toBeGreaterThan(0);
  });

  it("сохраняет выбранный стиль через защищённый API",async()=>{
    apiMock.mockResolvedValue({...appearance,completion_marker_style:"heart",resolved_marker_style:"heart",resolved_marker_color:"#c98291"});
    const close=vi.fn();
    render(<AppearanceProvider appearance={appearance}><SettingsModal onClose={close}/></AppearanceProvider>);
    fireEvent.click(screen.getByRole("radio",{name:/Сердечко/}));
    fireEvent.click(screen.getByRole("button",{name:"Сохранить"}));
    await waitFor(()=>expect(apiMock).toHaveBeenCalledWith("/api/auth/appearance/",expect.objectContaining({method:"PATCH",body:expect.stringContaining('"completion_marker_style":"heart"')})));
    expect(close).toHaveBeenCalled();
  });

  it("предпросмотр меняется локально и не создаёт задач",()=>{
    render(<AppearanceProvider appearance={appearance}><SettingsModal onClose={()=>undefined}/></AppearanceProvider>);
    const preview=screen.getByRole("button",{name:/Предпросмотр/});
    fireEvent.click(preview);
    expect(preview.getAttribute("aria-pressed")).toBe("true");
    expect(apiMock).not.toHaveBeenCalled();
  });
});
