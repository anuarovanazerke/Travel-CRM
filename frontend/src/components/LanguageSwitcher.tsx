import { useTranslation } from "react-i18next";
import { LANGUAGE_KEY, type Language } from "../i18n";

const choices: { code: Language; label: string }[] = [
  { code: "kk", label: "KK" },
  { code: "ru", label: "RU" },
  { code: "en", label: "EN" },
];

export function LanguageSwitcher({ className = "" }: { className?: string }) {
  const { i18n } = useTranslation();
  const active = i18n.language.split("-")[0];
  return <div className={`language-switcher ${className}`} role="group" aria-label={i18n.t("language.selector")}>
    {choices.map(({ code, label }, index) => <span className="language-option" key={code}>
      {index > 0 && <span aria-hidden="true">|</span>}
      <button type="button" lang={code} aria-pressed={active === code} className={active === code ? "active" : ""} onClick={() => {
        localStorage.setItem(LANGUAGE_KEY, code);
        document.documentElement.lang = code;
        void i18n.changeLanguage(code);
      }}>{label}</button>
    </span>)}
  </div>;
}
