import 'package:flutter_test/flutter_test.dart';
import 'package:porua/main.dart';

void main() {
  testWidgets('App smoke test', (WidgetTester tester) async {
    await tester.pumpWidget(const PoruaApp());
    expect(find.text('পড়ুয়া'), findsOneWidget);
  });
}
