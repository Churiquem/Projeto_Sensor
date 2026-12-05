// Instrumentação Eletrônica: HC-SR04 vs. Sharp GP2Y0A21YK0F
// Formato CSV Serial (115200 bps): distancia_ultrassonico,distancia_infravermelho

const int PIN_TRIG = 9;
const int PIN_ECHO = 10;
const int PIN_SHARP = A0;

void setup() {
  Serial.begin(115200);
  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
}

float lerUltrassonicoCm() {
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);

  // Timeout de 25000 us (~4,2 m) para evitar bloqueio
  long duracaoUs = pulseIn(PIN_ECHO, HIGH, 25000UL);
  if (duracaoUs == 0) return 80.0;
  return (duracaoUs * 0.0343f) / 2.0f;
}

float lerSharpCm() {
  // Média rápida de 5 conversões ADC para estabilidade elétrica de barramento
  int somaAdc = 0;
  for (int i = 0; i < 5; i++) {
    somaAdc += analogRead(PIN_SHARP);
    delayMicroseconds(500);
  }
  float tensao = (somaAdc / 5.0f) * (5.0f / 1023.0f);
  if (tensao < 0.35f) tensao = 0.35f;

  // Curva empírica padrão do datasheet Sharp GP2Y0A21YK0F (10 a 80 cm)
  float distCm = 29.988f * pow(tensao, -1.173f);
  return distCm;
}

void loop() {
  float dUltrassonico = lerUltrassonicoCm();
  float dInfravermelho = lerSharpCm();

  Serial.print(dUltrassonico, 2);
  Serial.print(",");
  Serial.println(dInfravermelho, 2);

  delay(80); // ~12,5 Hz (30 leituras em ~2,4 segundos)
}