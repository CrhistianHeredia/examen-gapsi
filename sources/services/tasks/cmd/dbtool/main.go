// Command dbtool siembra o limpia las tareas de un usuario en Firestore.
//
//	dbtool seed    -uid <uid> [-project <id>]
//	dbtool cleanup -uid <uid> [-project <id>]
//
// Con FIRESTORE_EMULATOR_HOST usa el emulador (proyecto por defecto
// demo-task-manager). Sin emulador exige -project explícito, para no tocar un
// proyecto real por accidente. La entrada del operador son scripts-db/*.sh.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"
	"time"

	"cloud.google.com/go/firestore"

	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/dbtool"
	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/store"
	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/task"
)

const usage = "uso: dbtool seed|cleanup -uid <uid> [-project <id>]"

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "dbtool:", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) == 0 || (args[0] != "seed" && args[0] != "cleanup") {
		return errors.New(usage)
	}
	cmd := args[0]
	fs := flag.NewFlagSet(cmd, flag.ContinueOnError)
	uid := fs.String("uid", "", "uid del usuario (obligatorio)")
	project := fs.String("project", "", "ID del proyecto; obligatorio sin FIRESTORE_EMULATOR_HOST")
	if err := fs.Parse(args[1:]); err != nil {
		return err
	}
	if fs.NArg() > 0 {
		return errors.New(usage)
	}
	emulator := os.Getenv("FIRESTORE_EMULATOR_HOST") != ""
	if *project == "" {
		if !emulator {
			return errors.New("sin FIRESTORE_EMULATOR_HOST hay que pasar -project explícito")
		}
		*project = "demo-task-manager"
	}

	ctx := context.Background()
	client, err := firestore.NewClient(ctx, *project)
	if err != nil {
		return err
	}
	defer client.Close()

	target := *project
	if emulator {
		target += " (emulador " + os.Getenv("FIRESTORE_EMULATOR_HOST") + ")"
	}
	switch cmd {
	case "seed":
		svc := task.NewService(store.NewFirestore(client), dbtool.StrictClock(time.Now))
		n, err := dbtool.Seed(ctx, svc, *uid)
		if err != nil {
			return err
		}
		fmt.Printf("sembradas %d tareas para %s en %s\n", n, *uid, target)
	case "cleanup":
		n, err := dbtool.Cleanup(ctx, client, *uid)
		if err != nil {
			return err
		}
		fmt.Printf("borradas %d tareas de %s en %s\n", n, *uid, target)
	}
	return nil
}
