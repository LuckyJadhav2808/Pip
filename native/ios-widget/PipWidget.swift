import WidgetKit
import SwiftUI

struct PipWidgetEntry: TimelineEntry {
    let date: Date
    let streak: Int
    let tasks: [String]
}

struct PipProvider: TimelineProvider {
    private let appGroup = "group.app.pipnotes.local"

    func placeholder(in context: Context) -> PipWidgetEntry {
        PipWidgetEntry(date: Date(), streak: 3, tasks: ["Buy oat milk", "Call mum at 5pm"])
    }

    func getSnapshot(in context: Context, completion: @escaping (PipWidgetEntry) -> Void) {
        completion(loadEntry())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<PipWidgetEntry>) -> Void) {
        let entry = loadEntry()
        let next = Calendar.current.date(byAdding: .minute, value: 30, to: Date()) ?? Date()
        completion(Timeline(entries: [entry], policy: .after(next)))
    }

    private func loadEntry() -> PipWidgetEntry {
        guard let url = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
            .appendingPathComponent("pip-widget-snapshot.json"),
              let data = try? Data(contentsOf: url),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return PipWidgetEntry(date: Date(), streak: 0, tasks: ["Open Pip to plan today"])
        }
        let streak = json["streak"] as? Int ?? 0
        let rawTasks = (json["topTasks"] as? [[String: Any]]) ?? []
        let titles = rawTasks.compactMap { $0["title"] as? String }
        return PipWidgetEntry(date: Date(), streak: streak, tasks: titles.isEmpty ? ["All clear today"] : titles)
    }
}

struct PipWidgetEntryView: View {
    var entry: PipProvider.Entry

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("Pip · Today")
                    .font(.caption.bold())
                Spacer()
                Text("🔥 \(entry.streak)")
                    .font(.caption.bold())
            }
            ForEach(entry.tasks.prefix(3), id: \.self) { task in
                Text("• \(task)")
                    .font(.footnote.weight(.semibold))
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
        }
        .padding()
        .containerBackground(Color(red: 1.0, green: 0.90, blue: 0.60), for: .widget)
    }
}

@main
struct PipWidget: Widget {
    let kind: String = "PipWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: PipProvider()) { entry in
            PipWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("Pip Today")
        .description("Today's top tasks and your local streak.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
