// newtab-server: serves the built NewTab page (dist/) and two same-origin helpers, stdlib only.
//
//	/nas/*     reverse proxy to controlSite on the NAS (prefix stripped), so the page needs no CORS.
//	/api/gold  24k gold price per gram in JOD from MetalpriceAPI, cached in memory for 9 h.
//	           The key comes from env GOLD_API_KEY, never from the bundle.
//	/*         files from -dir; unknown paths fall back to index.html.
//
// Build: go build -o .build/newtab-server server/main.go
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	goldMaxAge     = 9 * time.Hour
	gramsPerOunce  = 31.1035
	goldCurrency   = "JOD"
	maxGoldBodyLen = 64 << 10
)

func main() {
	addr := flag.String("addr", "127.0.0.1:5000", "listen address")
	dir := flag.String("dir", "dist", "built page directory")
	nas := flag.String("nas", "http://192.168.1.2:8080", "controlSite base URL")
	flag.Parse()

	target, err := url.Parse(*nas)
	if err != nil {
		log.Fatalf("bad -nas: %v", err)
	}
	if _, err := os.Stat(filepath.Join(*dir, "index.html")); err != nil {
		log.Fatalf("no index.html in %s (run npm run build): %v", *dir, err)
	}

	mux := http.NewServeMux()
	mux.Handle("/nas/", nasProxy(target))
	mux.Handle("GET /api/gold", &gold{key: os.Getenv("GOLD_API_KEY"), client: &http.Client{Timeout: 10 * time.Second}})
	mux.Handle("/", spa(*dir))

	srv := &http.Server{Addr: *addr, Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	log.Printf("newtab on http://%s (NAS %s)", *addr, target)
	log.Fatal(srv.ListenAndServe())
}

// nasProxy forwards /nas/x to <target>/x. controlSite answers start/stop slowly (up to ~60 s), so no
// response timeout here; the page sets its own per-call timeouts.
func nasProxy(target *url.URL) http.Handler {
	p := &httputil.ReverseProxy{
		Rewrite: func(r *httputil.ProxyRequest) {
			r.SetURL(target)
			r.Out.URL.Path = strings.TrimPrefix(r.In.URL.Path, "/nas")
			r.Out.URL.RawPath = ""
			r.Out.Host = target.Host
			// Same-origin to the browser; don't pass its Origin on, so controlSite treats it like curl.
			r.Out.Header.Del("Origin")
			r.Out.Header.Del("Referer")
		},
		ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
			log.Printf("nas %s %s: %v", r.Method, r.URL.Path, err)
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": "NAS unreachable"})
		},
	}
	return p
}

// spa serves files from dir, and index.html for anything that isn't a file.
func spa(dir string) http.Handler {
	files := http.FileServer(http.Dir(dir))
	index := filepath.Join(dir, "index.html")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		clean := filepath.Clean("/" + r.URL.Path)
		if st, err := os.Stat(filepath.Join(dir, clean)); err == nil && !st.IsDir() {
			// Vite puts content-hashed files in /assets: cache them for good.
			if strings.HasPrefix(clean, "/assets/") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
			files.ServeHTTP(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeFile(w, r, index)
	})
}

type gold struct {
	key    string
	client *http.Client

	mu      sync.Mutex
	perGram float64
	fetched time.Time
}

func (g *gold) ServeHTTP(w http.ResponseWriter, _ *http.Request) {
	g.mu.Lock()
	defer g.mu.Unlock() // also stops concurrent tabs from each calling the API
	if time.Since(g.fetched) > goldMaxAge {
		p, err := g.fetch()
		if err != nil {
			log.Printf("gold: %v", err)
			if g.fetched.IsZero() {
				writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
				return
			}
			// keep serving the stale price rather than nothing
		} else {
			g.perGram, g.fetched = p, time.Now()
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"per_gram_24k": g.perGram,
		"currency":     goldCurrency,
		"fetched_at":   g.fetched.UTC().Format(time.RFC3339),
	})
}

func (g *gold) fetch() (float64, error) {
	if g.key == "" {
		return 0, errors.New("GOLD_API_KEY not set")
	}
	u := "https://api.metalpriceapi.com/v1/latest?" + url.Values{
		"api_key":    {g.key},
		"base":       {goldCurrency},
		"currencies": {"XAU"},
	}.Encode()
	res, err := g.client.Get(u)
	if err != nil {
		// the error string contains the URL, and so the key
		return 0, errors.New("gold API unreachable")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("gold API: HTTP %d", res.StatusCode)
	}
	var body struct {
		Rates map[string]float64 `json:"rates"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, maxGoldBodyLen)).Decode(&body); err != nil {
		return 0, fmt.Errorf("gold API: %v", err)
	}
	perOunce := body.Rates[goldCurrency+"XAU"]
	if perOunce <= 0 {
		return 0, errors.New("gold API: no " + goldCurrency + "XAU rate")
	}
	return perOunce / gramsPerOunce, nil
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}
