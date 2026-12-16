// Command server arranca el servicio de tareas (Go, net/http).
package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"cloud.google.com/go/firestore"
	firebase "firebase.google.com/go/v4"

	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/auth"
	httpapi "github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/http"
	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/logging"
	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/store"
	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/task"
)

func main() {
	logger := logging.New(os.Stdout)
	if err := run(logger); err != nil {
		logger.Error("el servidor terminó con error", "error", err.Error())
		os.Exit(1)
	}
}

// PATTERN: Dependency Injection — main es la raíz de composición: construye los
// clientes una sola vez por instancia (AD-11) y conecta repo → servicio → handlers.
func run(logger *slog.Logger) error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	projectID := os.Getenv("GOOGLE_CLOUD_PROJECT")
	if projectID == "" {
		projectID = firestore.DetectProjectID
	}

	fs, err := firestore.NewClient(ctx, projectID)
	if err != nil {
		return err
	}
	defer fs.Close()

	var cfg *firebase.Config
	if p := os.Getenv("GOOGLE_CLOUD_PROJECT"); p != "" {
		cfg = &firebase.Config{ProjectID: p}
	}
	app, err := firebase.NewApp(ctx, cfg)
	if err != nil {
		return err
	}
	authClient, err := app.Auth(ctx)
	if err != nil {
		return err
	}

	repo := store.NewFirestore(fs)
	svc := task.NewService(repo, time.Now)
	handler := httpapi.New(svc, auth.NewFirebaseVerifier(authClient), logger)

	port := os.Getenv("PORT")
	if port == "" {
		port = "8081"
	}
	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		logger.Info("servicio de tareas escuchando", "port", port)
		errCh <- srv.ListenAndServe()
	}()

	select {
	case err := <-errCh:
		if err == http.ErrServerClosed {
			return nil
		}
		return err
	case <-ctx.Done():
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return srv.Shutdown(shutdownCtx)
	}
}
