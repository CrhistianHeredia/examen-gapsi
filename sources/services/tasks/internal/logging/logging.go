// Package logging crea el logger JSON del servicio con los nombres de campo que
// entiende Cloud Logging: "severity" y "message".
package logging

import (
	"io"
	"log/slog"
)

// New devuelve un logger slog JSON que escribe en w.
func New(w io.Writer) *slog.Logger {
	return slog.New(slog.NewJSONHandler(w, &slog.HandlerOptions{ReplaceAttr: cloudLoggingAttr}))
}

// cloudLoggingAttr renombra level→severity (WARN→WARNING) y msg→message.
func cloudLoggingAttr(groups []string, a slog.Attr) slog.Attr {
	if len(groups) > 0 {
		return a
	}
	switch a.Key {
	case slog.LevelKey:
		sev := a.Value.String()
		if lvl, ok := a.Value.Any().(slog.Level); ok {
			switch {
			case lvl >= slog.LevelError:
				sev = "ERROR"
			case lvl >= slog.LevelWarn:
				sev = "WARNING"
			case lvl >= slog.LevelInfo:
				sev = "INFO"
			default:
				sev = "DEBUG"
			}
		}
		return slog.String("severity", sev)
	case slog.MessageKey:
		return slog.Attr{Key: "message", Value: a.Value}
	}
	return a
}
