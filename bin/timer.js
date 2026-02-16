#!/usr/bin/env node
import { Command } from "commander";
import chalk from "chalk";
import fs from "fs";
import os from "os";
import path from "path";

const program = new Command();
const CONFIG_DIR = path.join(os.homedir(), ".config", "timer");
const SESSIONS_FILE = path.join(CONFIG_DIR, "sessions.json");
const ACTIVE_FILE = path.join(CONFIG_DIR, "active.json");

function ensureStore() {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  if (!fs.existsSync(SESSIONS_FILE)) {
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify([]));
  }
}

function readJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, "utf-8"));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function readSessions() {
  ensureStore();
  return readJson(SESSIONS_FILE, []);
}

function writeSessions(sessions) {
  ensureStore();
  writeJson(SESSIONS_FILE, sessions);
}

function readActive() {
  ensureStore();
  return readJson(ACTIVE_FILE, null);
}

function writeActive(active) {
  ensureStore();
  writeJson(ACTIVE_FILE, active);
}

function clearActive() {
  if (fs.existsSync(ACTIVE_FILE)) fs.unlinkSync(ACTIVE_FILE);
}

function formatDuration(totalSec) {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = String(Math.floor(sec / 3600)).padStart(2, "0");
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

function dateKey(d) {
  const dt = new Date(d);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function startOfDay(d) {
  const dt = new Date(d);
  dt.setHours(0, 0, 0, 0);
  return dt;
}

function endOfDay(d) {
  const dt = new Date(d);
  dt.setHours(23, 59, 59, 999);
  return dt;
}

function generateId() {
  const base = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${base}-${rand}`;
}

function sumByProject(sessions) {
  const totals = new Map();
  for (const s of sessions) {
    const key = s.project;
    const prev = totals.get(key) || 0;
    totals.set(key, prev + s.durationSec);
  }
  return totals;
}

function printSessionLine(s) {
  const tag = s.tag ? chalk.gray(`#${s.tag}`) : "";
  const start = new Date(s.start).toLocaleString();
  const end = s.end ? new Date(s.end).toLocaleString() : "-";
  const duration = formatDuration(s.durationSec || 0);
  const id = chalk.dim(s.id);
  console.log(`${id}  ${chalk.cyan(s.project)} ${tag}  ${start} → ${end}  ${chalk.green(duration)}`);
}

program
  .name("timer")
  .description("CLI de time tracking")
  .version("1.0.0");

program
  .command("start")
  .argument("<proyecto>", "Nombre del proyecto")
  .option("--tag <tag>", "Etiqueta")
  .description("Inicia timer para un proyecto")
  .action((project, options) => {
    const active = readActive();
    if (active) {
      const elapsed = (Date.now() - new Date(active.start).getTime()) / 1000;
      console.log(`${chalk.yellow("⏱️  Ya hay un timer activo")}: ${chalk.cyan(active.project)} ${active.tag ? chalk.gray(`#${active.tag}`) : ""} (${formatDuration(elapsed)})`);
      process.exit(1);
    }
    const now = new Date().toISOString();
    writeActive({ project, tag: options.tag || null, start: now });
    console.log(`${chalk.green("✅ Iniciado")}: ${chalk.cyan(project)} ${options.tag ? chalk.gray(`#${options.tag}`) : ""} ${chalk.dim(formatDuration(0))}`);
  });

program
  .command("stop")
  .description("Para el timer activo")
  .action(() => {
    const active = readActive();
    if (!active) {
      console.log(chalk.yellow("No hay timer activo"));
      process.exit(1);
    }
    const end = new Date();
    const start = new Date(active.start);
    const durationSec = Math.max(0, Math.floor((end.getTime() - start.getTime()) / 1000));
    const session = {
      id: generateId(),
      project: active.project,
      tag: active.tag || null,
      start: start.toISOString(),
      end: end.toISOString(),
      durationSec
    };
    const sessions = readSessions();
    sessions.push(session);
    writeSessions(sessions);
    clearActive();
    console.log(`${chalk.green("✅ Completado")}: ${chalk.cyan(active.project)} ${active.tag ? chalk.gray(`#${active.tag}`) : ""} ${chalk.green(formatDuration(durationSec))}`);
  });

program
  .command("status")
  .description("Muestra timer activo si hay")
  .action(() => {
    const active = readActive();
    if (!active) {
      console.log(chalk.dim("No hay timer activo"));
      return;
    }
    const elapsed = (Date.now() - new Date(active.start).getTime()) / 1000;
    console.log(`${chalk.yellow("⏱️  Activo")}: ${chalk.cyan(active.project)} ${active.tag ? chalk.gray(`#${active.tag}`) : ""} ${chalk.yellow(formatDuration(elapsed))}`);
  });

program
  .command("log")
  .description("Lista sesiones de hoy")
  .action(() => {
    const sessions = readSessions();
    const now = new Date();
    const start = startOfDay(now).getTime();
    const end = endOfDay(now).getTime();
    const today = sessions.filter((s) => {
      const t = new Date(s.end || s.start).getTime();
      return t >= start && t <= end;
    });

    if (!today.length) {
      console.log(chalk.dim("No hay sesiones hoy"));
      return;
    }

    console.log(chalk.bold("Sesiones de hoy:"));
    for (const s of today) printSessionLine(s);
  });

program
  .command("report")
  .description("Reporte de tiempo por proyecto")
  .option("--days <n>", "Cantidad de días", "7")
  .option("--project <name>", "Filtra por proyecto")
  .action((options) => {
    const days = Math.max(1, Number(options.days) || 7);
    const sessions = readSessions();

    const now = new Date();
    const rangeStart = startOfDay(new Date(now.getTime() - (days - 1) * 24 * 60 * 60 * 1000));
    const rangeEnd = endOfDay(now);

    const filtered = sessions.filter((s) => {
      if (!s.end) return false;
      const t = new Date(s.end).getTime();
      if (t < rangeStart.getTime() || t > rangeEnd.getTime()) return false;
      if (options.project && s.project !== options.project) return false;
      return true;
    });

    const byDay = new Map();
    for (const s of filtered) {
      const day = dateKey(s.end);
      if (!byDay.has(day)) byDay.set(day, new Map());
      const map = byDay.get(day);
      const prev = map.get(s.project) || 0;
      map.set(s.project, prev + s.durationSec);
    }

    console.log(`${chalk.bold("📊 Reporte")}: últimos ${days} días`);
    if (options.project) console.log(chalk.dim(`Proyecto: ${options.project}`));

    const sortedDays = Array.from(byDay.keys()).sort();
    if (!sortedDays.length) {
      console.log(chalk.dim("No hay sesiones en el rango"));
      return;
    }

    for (const day of sortedDays) {
      console.log(`\n${chalk.bold(day)}`);
      const map = byDay.get(day);
      for (const [project, total] of map.entries()) {
        console.log(`  ${chalk.cyan(project)}  ${chalk.green(formatDuration(total))}`);
      }
    }

    const totals = sumByProject(filtered);
    if (totals.size) {
      console.log(`\n${chalk.bold("Totales por proyecto")}`);
      for (const [project, total] of totals.entries()) {
        console.log(`  ${chalk.cyan(project)}  ${chalk.green(formatDuration(total))}`);
      }
    }

    const weeklyStart = startOfDay(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000));
    const weekly = sessions.filter((s) => {
      if (!s.end) return false;
      const t = new Date(s.end).getTime();
      if (t < weeklyStart.getTime() || t > rangeEnd.getTime()) return false;
      if (options.project && s.project !== options.project) return false;
      return true;
    });
    const weeklyTotal = weekly.reduce((acc, s) => acc + s.durationSec, 0);
    console.log(`\n${chalk.bold("Total semanal")}: ${chalk.green(formatDuration(weeklyTotal))}`);
  });

program
  .command("projects")
  .description("Lista proyectos con tiempo total")
  .action(() => {
    const sessions = readSessions();
    if (!sessions.length) {
      console.log(chalk.dim("No hay sesiones"));
      return;
    }
    const totals = sumByProject(sessions);
    console.log(chalk.bold("Proyectos:"));
    for (const [project, total] of totals.entries()) {
      console.log(`  ${chalk.cyan(project)}  ${chalk.green(formatDuration(total))}`);
    }
  });

program
  .command("delete")
  .argument("<id>", "ID de sesión")
  .description("Borra una sesión")
  .action((id) => {
    const sessions = readSessions();
    const next = sessions.filter((s) => s.id !== id);
    if (next.length === sessions.length) {
      console.log(chalk.yellow("ID no encontrado"));
      process.exit(1);
    }
    writeSessions(next);
    console.log(chalk.green("✅ Sesión borrada"));
  });

program
  .command("edit")
  .argument("<id>", "ID de sesión")
  .requiredOption("--duration <mins>", "Duración en minutos")
  .description("Edita duración de sesión")
  .action((id, options) => {
    const mins = Number(options.duration);
    if (!Number.isFinite(mins) || mins <= 0) {
      console.log(chalk.red("Duración inválida"));
      process.exit(1);
    }
    const sessions = readSessions();
    const idx = sessions.findIndex((s) => s.id === id);
    if (idx === -1) {
      console.log(chalk.yellow("ID no encontrado"));
      process.exit(1);
    }
    const s = sessions[idx];
    const start = new Date(s.start);
    const durationSec = Math.floor(mins * 60);
    const end = new Date(start.getTime() + durationSec * 1000);
    sessions[idx] = { ...s, durationSec, end: end.toISOString() };
    writeSessions(sessions);
    console.log(chalk.green("✅ Sesión actualizada"));
  });

program.parse();
