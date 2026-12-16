// Package dbtool siembra y limpia las tareas de un usuario en Firestore
// (REQ-15, REQ-39). La semilla crea las tareas con task.Service, así sus
// searchTokens son siempre los mismos que genera el servicio (AD-6).
package dbtool

import (
	"context"
	"errors"
	"strings"
	"sync"
	"time"

	"cloud.google.com/go/firestore"

	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/task"
)

// BatchSize es cuántos documentos borra Cleanup en cada lote.
const BatchSize = 400

// ErrBadUID indica un uid vacío o que no puede ser un ID de documento.
var ErrBadUID = errors.New("uid vacío o inválido")

// SampleTasks son las tareas de ejemplo de la semilla (en español, con acentos).
var SampleTasks = []task.CreateInput{
	{Title: "Reunión con el equipo", Description: "Revisar el avance de la demo y los pendientes de la semana"},
	{Title: "Comprar pan", Description: "Pan dulce y bolillos para el desayuno"},
	{Title: "Preparar la presentación", Description: "Diapositivas de la reunión con el cliente"},
	{Title: "Llamar a mamá", Description: ""},
	{Title: "Pagar la luz", Description: "Vence el viernes; pagar en línea"},
	{Title: "Estudiar Go", Description: "Repasar interfaces, contextos y pruebas"},
	{Title: "Revisar correo", Description: "Responder los pendientes del proyecto"},
	{Title: "Ir al gimnasio", Description: "Rutina de piernas y cardio"},
	{Title: "Cita con el médico", Description: "Llevar los análisis de sangre"},
	{Title: "Lavar el coche", Description: ""},
	{Title: "Planear vacaciones", Description: "Comparar vuelos a Mérida y Oaxaca"},
	{Title: "Leer un capítulo", Description: "Continuar la novela de García Márquez"},
	{Title: "Actualizar el currículum", Description: "Añadir el proyecto del gestor de tareas"},
	{Title: "Regar las plantas", Description: "Las del balcón necesitan más agua"},
	{Title: "Cocinar la cena", Description: "Enchiladas verdes con pollo"},
	{Title: "Reunión de vecinos", Description: "Tema: mantenimiento del elevador"},
	{Title: "Escribir pruebas", Description: "Cubrir la búsqueda por palabra en el servicio"},
	{Title: "Desplegar la demo", Description: "Cloud Run en us-central1"},
	{Title: "Comprar regalo", Description: "Cumpleaños de Sofía el sábado"},
	{Title: "Ordenar el escritorio", Description: ""},
	{Title: "Renovar el pasaporte", Description: "Agendar cita en la Secretaría"},
	{Title: "Aprender inglés", Description: "Practicar 20 minutos al día"},
	{Title: "Sacar la basura", Description: "Martes y jueves"},
	{Title: "Revisar presupuesto", Description: "Gastos del mes y ahorro para diciembre"},
	{Title: "Mañana: café con Ana", Description: "Hablar de la reunión del lunes"},
}

func checkUID(uid string) error {
	if strings.TrimSpace(uid) == "" || strings.Contains(uid, "/") || uid == "." || uid == ".." {
		return ErrBadUID
	}
	return nil
}

// StrictClock devuelve un reloj que nunca repite ni retrocede (avanza al
// menos 1 µs por llamada), para que cada tarea sembrada tenga createdAt distinto.
func StrictClock(now func() time.Time) func() time.Time {
	var mu sync.Mutex
	var last time.Time
	return func() time.Time {
		mu.Lock()
		defer mu.Unlock()
		t := now().UTC().Truncate(time.Microsecond)
		if !t.After(last) {
			t = last.Add(time.Microsecond)
		}
		last = t
		return t
	}
}

// Seed crea SampleTasks para uid con svc y devuelve cuántas creó.
func Seed(ctx context.Context, svc *task.Service, uid string) (int, error) {
	if err := checkUID(uid); err != nil {
		return 0, err
	}
	for i, in := range SampleTasks {
		if _, err := svc.Create(ctx, uid, in); err != nil {
			return i, err
		}
	}
	return len(SampleTasks), nil
}

// Cleanup borra todos los documentos de users/{uid}/tasks en lotes de
// BatchSize y devuelve cuántos borró. No toca otros uid.
func Cleanup(ctx context.Context, client *firestore.Client, uid string) (int, error) {
	if err := checkUID(uid); err != nil {
		return 0, err
	}
	coll := client.Collection("users").Doc(uid).Collection("tasks")
	total := 0
	for {
		refs, err := coll.Select().Limit(BatchSize).Documents(ctx).GetAll()
		if err != nil {
			return total, err
		}
		if len(refs) == 0 {
			return total, nil
		}
		bw := client.BulkWriter(ctx)
		jobs := make([]*firestore.BulkWriterJob, 0, len(refs))
		for _, snap := range refs {
			job, err := bw.Delete(snap.Ref)
			if err != nil {
				bw.End()
				return total, err
			}
			jobs = append(jobs, job)
		}
		bw.End()
		for _, job := range jobs {
			if _, err := job.Results(); err != nil {
				return total, err
			}
		}
		total += len(refs)
	}
}
