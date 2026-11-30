import { useState, useRef } from "react";
import { ShieldIcon, UnlockIcon } from "./Icons";
import "./PinLock.css";

function getAdminPin() {
  return localStorage.getItem("yatra_admin_pin") || "1234";
}

export default function PinLock({ onUnlock, onCancel }) {
  const [digits, setDigits] = useState(["", "", "", ""]);
  const [error, setError] = useState("");
  const inputRefs = [useRef(null), useRef(null), useRef(null), useRef(null)];

  const handleChange = (index, value) => {
    // Take only the last numeric character typed
    const num = value.replace(/\D/g, "").slice(-1);
    const newDigits = [...digits];
    newDigits[index] = num;
    setDigits(newDigits);
    setError("");

    // If entered a number, auto-focus next box
    if (num && index < 3) {
      inputRefs[index + 1].current?.focus();
    }

    // If all 4 digits are filled, auto-submit
    if (num && index === 3 && newDigits.every((d) => d !== "")) {
      const fullPin = newDigits.join("");
      const validPin = getAdminPin();
      if (fullPin === validPin) {
        sessionStorage.setItem("yatra_crm_auth", "true");
        onUnlock();
      } else {
        setError("Incorrect PIN! Please enter the valid security PIN.");
        setDigits(["", "", "", ""]);
        inputRefs[0].current?.focus();
      }
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs[index - 1].current?.focus();
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const fullPin = digits.join("");
    const validPin = getAdminPin();
    if (fullPin === validPin) {
      sessionStorage.setItem("yatra_crm_auth", "true");
      onUnlock();
    } else {
      setError("Incorrect PIN! Please enter the valid security PIN.");
      setDigits(["", "", "", ""]);
      inputRefs[0].current?.focus();
    }
  };

  return (
    <div className="pin-screen-wrapper">
      <div className="pin-card-box">
        <div className="pin-brand-icon">ॐ</div>
        <h2>Yatra Saathi CRM</h2>
        <p>Enter your 4-digit security PIN to unlock the organiser CRM</p>

        <form className="pin-form" onSubmit={handleSubmit}>
          <div className="pin-boxes-row">
            {digits.map((digit, idx) => (
              <input
                key={idx}
                ref={inputRefs[idx]}
                className={`pin-box-input ${digit ? "has-value" : ""}`}
                type="password"
                inputMode="numeric"
                maxLength={1}
                value={digit}
                onChange={(e) => handleChange(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                autoComplete="off"
                autoFocus={idx === 0}
              />
            ))}
          </div>

          {error && <div className="pin-error-badge">{error}</div>}

          <button type="submit" className="pin-unlock-btn">
            <UnlockIcon size={17} />
            <span>Unlock Dashboard</span>
          </button>

          <button type="button" className="pin-back-link" onClick={onCancel}>
            ← Return to Public Website
          </button>
        </form>

        <div className="pin-hint-tag">
          <ShieldIcon size={13} />
          <span>Protected Organiser Workspace</span>
        </div>
      </div>
    </div>
  );
}
