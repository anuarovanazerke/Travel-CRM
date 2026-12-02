import { useEffect, useRef } from "react";
import { ArcElement, BarController, BarElement, CategoryScale, Chart, DoughnutController, LinearScale, Tooltip } from "chart.js";

Chart.register(ArcElement, BarController, BarElement, CategoryScale, DoughnutController, LinearScale, Tooltip);

export function MonthlyBookingsChart({ labels, values }: { labels: string[]; values: number[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvas.current || canvas.current.clientWidth === 0) return;
    const chart = new Chart(canvas.current, {
      type: "bar",
      data: { labels, datasets: [{ data: values, backgroundColor: "#1f4e9e", hoverBackgroundColor: "#163c7b", borderRadius: 5, maxBarThickness: 38 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { displayColors: false } }, scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: "#66758b", font: { family: "Inter, sans-serif" } } }, y: { beginAtZero: true, ticks: { precision: 0, color: "#66758b" }, grid: { color: "#edf0f4" }, border: { display: false } } } },
    });
    return () => chart.destroy();
  }, [labels, values]);
  return <div className="dashboard-chart"><canvas ref={canvas} aria-label="Bookings by month" role="img" /></div>;
}

export function ClientSourceChart({ labels, values }: { labels: string[]; values: number[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvas.current || canvas.current.clientWidth === 0) return;
    const chart = new Chart(canvas.current, {
      type: "doughnut",
      data: { labels, datasets: [{ data: values, backgroundColor: ["#1f4e9e", "#68a2dc", "#69ad8a", "#e8a644"], borderWidth: 0, hoverOffset: 5 }] },
      options: { maintainAspectRatio: false, cutout: "70%", plugins: { legend: { display: false }, tooltip: { callbacks: { label: (context) => ` ${context.label}: ${context.formattedValue}` } } } },
    });
    return () => chart.destroy();
  }, [labels, values]);
  return <div className="source-donut-wrap"><canvas ref={canvas} aria-label="Clients by source" role="img" /></div>;
}
