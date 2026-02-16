# timer

CLI de time tracking en Node.js.

## Instalación

```bash
npm install
npm link
```

## Uso

```bash
timer start proyecto-x --tag diseño
```

```bash
timer status
```

```bash
timer stop
```

```bash
timer log
```

```bash
timer report --days 7
```

```bash
timer report --project proyecto-x --days 14
```

```bash
timer projects
```

```bash
timer delete <id>
```

```bash
timer edit <id> --duration 90
```

## Datos

Los datos se guardan en `~/.config/timer/`:

- `sessions.json` sesiones completadas
- `active.json` sesión en curso
